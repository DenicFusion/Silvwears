import {
  ArrowLeft,
  Check,
  Globe,
  Images,
  Layers,
  Loader2,
  Plus,
  RotateCw,
  Scissors,
  Upload,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  adminAnalyzeProductColors,
  adminBulkCreateProducts,
  adminBulkGroupImages,
  adminBulkSynthesizeGroups,
  type BulkCreateProductPayload,
  type GeminiImageInput,
} from '../../lib/api';
import {
  compressImageUrlToDataUrl,
  isCloudinaryConfigured,
  uploadRemoteDataUrlToCloudinary,
  uploadToCloudinary,
} from '../../lib/cloudinary';
import {
  CLOTHING_SIZE_OPTIONS,
  DEFAULT_AI_TONE,
  DEFAULT_CATEGORIES,
  normalizeNigerianSizes,
  SIZE_TYPE_DEFAULTS,
  slugifyProductName,
} from '../../shared/defaults';
import {
  getImageUrl,
  majorToCents,
  normalizeHexColor,
  sanitizeCategoryName,
  type ProductColor,
  type ProductImageEntry,
  type ProductStatus,
  type SizeType,
  type StorePublicSettings,
} from '../../shared/types';
import type { AdminToastTone } from './AdminProductsTab';

const BULK_STORAGE_KEY = 'silvwears_bulk_upload_queue_v1';
const MAX_BULK_IMAGES = 50;
const SYNTH_CONCURRENCY = 3;
const GROUP_FALLBACK_CHUNK = 16;

export interface BulkDraftItem {
  tempId: string;
  name: string;
  shortName: string;
  brand: string;
  cat: string;
  base: string;
  markup: string;
  price: string;
  stock: string;
  sizeType: SizeType;
  sizesText: string;
  images: ProductImageEntry[];
  colors: ProductColor[];
  synthError?: string;
}

interface AdminBulkUploadPanelProps {
  open: boolean;
  onToggleOpen: (open: boolean) => void;
  settings: StorePublicSettings;
  knownBrands: string[];
  onRefresh: () => Promise<void>;
  notify: (msg: string, tone?: AdminToastTone) => void;
  onQueueCountChange?: (count: number) => void;
}

function calcSellingMajor(baseVal: number, markupPct: number): number {
  if (!Number.isFinite(baseVal) || baseVal <= 0) return 0;
  const pct = Number.isFinite(markupPct) && markupPct >= 0 ? markupPct : 0;
  return Math.round(baseVal * (1 + pct / 100) * 100) / 100;
}

function parseSizesInput(raw: string): string[] {
  return Array.from(
    new Set(
      raw
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
    )
  ).slice(0, 20);
}

function dedupeColors(list: ProductColor[]): ProductColor[] {
  const byKey = new Map<string, ProductColor>();
  for (const c of list) {
    const cleanName = c.name.trim().slice(0, 40);
    if (!cleanName) continue;
    const key = cleanName.toLowerCase();
    const cleanImg = c.imageUrl?.trim() || '';
    const existing = byKey.get(key);
    if (!existing) {
      byKey.set(key, {
        name: cleanName,
        hex: normalizeHexColor(c.hex),
        ...(cleanImg ? { imageUrl: cleanImg } : {}),
        ...(c.source ? { source: c.source } : {}),
      });
    } else if (!existing.imageUrl && cleanImg) {
      byKey.set(key, { ...existing, imageUrl: cleanImg });
    }
    if (byKey.size >= 20) break;
  }
  return Array.from(byKey.values());
}

function makeTempId(): string {
  return `blk-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

function isPlaceholderTitle(name: string): boolean {
  const clean = name.trim();
  return (
    !clean ||
    /^(?:product(?:\s+\d+)?|untitled(?:\s+product)?)$/i.test(clean)
  );
}

function isIncompleteBulkItem(item: BulkDraftItem): boolean {
  return (
    Boolean(item.synthError) ||
    isPlaceholderTitle(item.name) ||
    majorToCents(Number(item.price)) <= 0
  );
}

function loadStoredQueue(): BulkDraftItem[] {
  try {
    const raw = localStorage.getItem(BULK_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is BulkDraftItem =>
        Boolean(
          item &&
            typeof item === 'object' &&
            typeof item.tempId === 'string' &&
            Array.isArray(item.images)
        )
    );
  } catch {
    return [];
  }
}

export function AdminBulkUploadPanel({
  open,
  onToggleOpen,
  settings,
  knownBrands,
  onRefresh,
  notify,
  onQueueCountChange,
}: AdminBulkUploadPanelProps) {
  const [queue, setQueue] = useState<BulkDraftItem[]>(() => loadStoredQueue());
  const [stageLabel, setStageLabel] = useState<string | null>(null);
  const [savingAllMode, setSavingAllMode] = useState<ProductStatus | null>(null);
  const [busyItemId, setBusyItemId] = useState<string | null>(null);
  const [retryingItemId, setRetryingItemId] = useState<string | null>(null);
  const [searchingWebId, setSearchingWebId] = useState<string | null>(null);
  const [confirmClearAll, setConfirmClearAll] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const abortRef = useRef(false);
  // Session cache of client-compressed JPEG data URLs so AI calls skip Cloudinary fetches
  const thumbCacheRef = useRef<Map<string, string>>(new Map());
  const synthCacheRef = useRef<Map<string, string>>(new Map());

  useEffect(() => {
    onQueueCountChange?.(queue.length);
    try {
      if (queue.length > 0) {
        localStorage.setItem(BULK_STORAGE_KEY, JSON.stringify(queue));
      } else {
        localStorage.removeItem(BULK_STORAGE_KEY);
      }
    } catch {
      // ignore quota errors
    }
  }, [queue, onQueueCountChange]);

  const categories =
    settings.categories && settings.categories.length > 0
      ? settings.categories
      : DEFAULT_CATEGORIES;

  const incompleteItems = useMemo(
    () => queue.filter(isIncompleteBulkItem),
    [queue]
  );

  const completedCount = queue.length - incompleteItems.length;
  const isRunning = stageLabel !== null || savingAllMode !== null;

  const getGroupThumbInput = async (url: string): Promise<GeminiImageInput> => {
    let thumb = thumbCacheRef.current.get(url);
    if (!thumb) {
      const generated = await compressImageUrlToDataUrl(url, 224, 0.62);
      if (generated) {
        thumb = generated;
        thumbCacheRef.current.set(url, generated);
      }
    }
    return thumb ? { image: thumb, imageUrl: url } : { imageUrl: url };
  };

  const getSynthInput = async (url: string): Promise<GeminiImageInput> => {
    let preview = synthCacheRef.current.get(url);
    if (!preview) {
      const generated = await compressImageUrlToDataUrl(url, 720, 0.74);
      if (generated) {
        preview = generated;
        synthCacheRef.current.set(url, generated);
      }
    }
    return preview ? { image: preview, imageUrl: url } : { imageUrl: url };
  };

  const runSmartGrouping = async (
    entries: ProductImageEntry[]
  ): Promise<Array<{ imageIndices: number[]; hintTitle: string }>> => {
    const urls = entries.map(getImageUrl);
    // Hydrate tiny 224px thumbnails in batches of 8 so server never hits slow downloads
    const groupInputs: GeminiImageInput[] = new Array(urls.length);
    for (let i = 0; i < urls.length; i += 8) {
      const batch = urls.slice(i, i + 8);
      const resolved = await Promise.all(batch.map((u) => getGroupThumbInput(u)));
      resolved.forEach((inp, off) => {
        groupInputs[i + off] = inp;
      });
    }

    try {
      const res = await adminBulkGroupImages(groupInputs);
      if (res.groups && res.groups.length > 0) {
        return res.groups;
      }
    } catch (err) {
      // If a full 50-photo batch is rejected or times out, group in smaller chunks before giving up
      if (groupInputs.length > GROUP_FALLBACK_CHUNK) {
        try {
          const mergedGroups: Array<{
            imageIndices: number[];
            hintTitle: string;
          }> = [];
          for (
            let start = 0;
            start < groupInputs.length;
            start += GROUP_FALLBACK_CHUNK
          ) {
            if (abortRef.current) break;
            const end = Math.min(start + GROUP_FALLBACK_CHUNK, groupInputs.length);
            setStageLabel(`Pairing batch ${end}/${groupInputs.length}…`);
            const subRes = await adminBulkGroupImages(
              groupInputs.slice(start, end)
            );
            for (const g of subRes.groups || []) {
              mergedGroups.push({
                imageIndices: g.imageIndices.map((idx) => start + idx),
                hintTitle: g.hintTitle,
              });
            }
          }
          if (mergedGroups.length > 0) {
            return mergedGroups;
          }
        } catch {
          // Fall through cleanly below
        }
      }
      notify(
        `${err instanceof Error ? err.message : 'Grouping timed out'} — kept each photo separate so you can review or merge.`,
        'info'
      );
    }

    return entries.map((_, idx) => ({
      imageIndices: [idx],
      hintTitle: `Product ${idx + 1}`,
    }));
  };

  const synthesizeSingleGroupToDraft = async (
    tempId: string,
    images: ProductImageEntry[],
    hintTitle: string,
    knownCatPool: string[],
    fallbackDraft?: Partial<BulkDraftItem>
  ): Promise<BulkDraftItem> => {
    const defaultMarkup = settings.defaultMarkupPercent ?? 50;
    const urls = images.map(getImageUrl).filter(Boolean).slice(0, 8);
    const synthInputs = await Promise.all(urls.map((u) => getSynthInput(u)));

    try {
      const res = await adminBulkSynthesizeGroups({
        groups: [{ images: synthInputs, hintTitle }],
        brands: knownBrands,
        categories: knownCatPool,
        tone: settings.aiTone || DEFAULT_AI_TONE,
        currency: settings.currency || 'NGN',
      });
      const outcome = res.items?.[0];
      const ai = outcome?.result;
      if (!ai) {
        return {
          tempId,
          name: fallbackDraft?.name || hintTitle || 'Product',
          shortName: fallbackDraft?.shortName || '',
          brand: fallbackDraft?.brand || '',
          cat:
            fallbackDraft?.cat || knownCatPool[0] || DEFAULT_CATEGORIES[0],
          base: fallbackDraft?.base || '',
          markup: fallbackDraft?.markup || String(defaultMarkup),
          price: fallbackDraft?.price || '',
          stock: fallbackDraft?.stock || '',
          sizeType: fallbackDraft?.sizeType || 'clothing',
          sizesText:
            fallbackDraft?.sizesText || SIZE_TYPE_DEFAULTS.clothing.join(', '),
          images: images.slice(0, 8),
          colors: fallbackDraft?.colors || [],
          synthError: outcome?.error || 'Could not analyze product details.',
        };
      }

      const cleanCat =
        sanitizeCategoryName(ai.category) ||
        knownCatPool[0] ||
        DEFAULT_CATEGORIES[0];
      const existingCatMatch = knownCatPool.find(
        (c) => c.toLowerCase() === cleanCat.toLowerCase()
      );
      const finalCat = existingCatMatch || cleanCat;
      if (!existingCatMatch && finalCat) {
        knownCatPool.push(finalCat);
      }

      const baseNum = Number(ai.base_price) || 0;
      const selling = calcSellingMajor(baseNum, defaultMarkup);
      const normSizes =
        ai.size_type === 'none'
          ? []
          : normalizeNigerianSizes(
              ai.sizes?.length
                ? ai.sizes
                : SIZE_TYPE_DEFAULTS[ai.size_type || 'clothing'],
              ai.size_type
            ).sizes;

      return {
        tempId,
        name: ai.name || hintTitle || 'New product',
        shortName: (ai.short_name || '').slice(0, 60),
        brand: (ai.brand || '').slice(0, 80),
        cat: finalCat,
        base: baseNum > 0 ? String(baseNum) : '',
        markup: String(defaultMarkup),
        price: selling > 0 ? String(selling) : '',
        stock: fallbackDraft?.stock || '',
        sizeType: ai.size_type || 'clothing',
        sizesText: normSizes.join(', '),
        images: images.slice(0, 8),
        colors: Array.isArray(ai.colors) ? dedupeColors(ai.colors) : [],
      };
    } catch (err) {
      return {
        tempId,
        name: fallbackDraft?.name || hintTitle || 'Product',
        shortName: fallbackDraft?.shortName || '',
        brand: fallbackDraft?.brand || '',
        cat: fallbackDraft?.cat || knownCatPool[0] || DEFAULT_CATEGORIES[0],
        base: fallbackDraft?.base || '',
        markup: fallbackDraft?.markup || String(defaultMarkup),
        price: fallbackDraft?.price || '',
        stock: fallbackDraft?.stock || '',
        sizeType: fallbackDraft?.sizeType || 'clothing',
        sizesText:
          fallbackDraft?.sizesText || SIZE_TYPE_DEFAULTS.clothing.join(', '),
        images: images.slice(0, 8),
        colors: fallbackDraft?.colors || [],
        synthError:
          err instanceof Error ? err.message : 'Request failed. Tap Retry AI.',
      };
    }
  };

  const handleFilesSelected = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;

    const files = Array.from(fileList).filter((f) =>
      f.type.startsWith('image/')
    );
    if (files.length === 0) {
      notify('Select valid image files (JPG, PNG, or WebP).', 'err');
      return;
    }

    if (!isCloudinaryConfigured()) {
      notify(
        'Cloudinary upload is not configured yet. Configure VITE_CLOUDINARY_CLOUD_NAME first.',
        'err'
      );
      return;
    }

    const clipped = files.slice(0, MAX_BULK_IMAGES);
    if (files.length > MAX_BULK_IMAGES) {
      notify(
        `Processing the first ${MAX_BULK_IMAGES} images (maximum per bulk batch).`,
        'info'
      );
    }

    onToggleOpen(true);
    abortRef.current = false;

    try {
      // Stage 1: Concurrent Cloudinary uploads (concurrency = 4) + cache local previews
      const uploaded: Array<{ url: string; publicId: string }> = new Array(
        clipped.length
      );
      let completedUploads = 0;
      let failedUploads = 0;
      let nextFileIdx = 0;

      setStageLabel(`Uploading 0/${clipped.length} photos…`);

      const worker = async () => {
        while (!abortRef.current) {
          const i = nextFileIdx++;
          if (i >= clipped.length) break;
          try {
            let localPreview = '';
            const res = await uploadToCloudinary(clipped[i], {
              folder: 'silvwears/products',
              maxDim: 1100,
              quality: 0.82,
              onPreviewReady: (dataUrl) => {
                localPreview = dataUrl;
              },
            });
            uploaded[i] = res;
            if (localPreview) {
              // Cache compact synth preview + micro grouping thumbnail from already-decoded preview
              const [synthThumb, microThumb] = await Promise.all([
                compressImageUrlToDataUrl(localPreview, 720, 0.74),
                compressImageUrlToDataUrl(localPreview, 224, 0.62),
              ]);
              if (synthThumb) synthCacheRef.current.set(res.url, synthThumb);
              if (microThumb) thumbCacheRef.current.set(res.url, microThumb);
            }
          } catch {
            failedUploads++;
          } finally {
            completedUploads++;
            setStageLabel(
              `Uploading ${completedUploads}/${clipped.length} photos…`
            );
          }
        }
      };

      await Promise.all(
        Array.from({ length: Math.min(4, clipped.length) }, () => worker())
      );

      if (abortRef.current) {
        notify('Bulk upload cancelled.', 'info');
        return;
      }

      const validUploaded = uploaded.filter(
        (x): x is { url: string; publicId: string } => Boolean(x?.url)
      );

      if (validUploaded.length === 0) {
        notify(
          'Could not upload photos to Cloudinary. Check connection and try again.',
          'err'
        );
        return;
      }

      // Stage 2: Fast AI grouping using cached micro-thumbnails
      setStageLabel(
        `Grouping ${validUploaded.length} photos by product design & colors…`
      );
      const groupedIndices = await runSmartGrouping(validUploaded);

      if (abortRef.current) {
        notify('Bulk upload cancelled.', 'info');
        return;
      }

      // Create immediate placeholder cards for all grouped products so user sees progress live
      const defaultMarkup = settings.defaultMarkupPercent ?? 50;
      const initialPlaceholders: BulkDraftItem[] = groupedIndices.map((g) => ({
        tempId: makeTempId(),
        name: g.hintTitle || 'Product',
        shortName: '',
        brand: '',
        cat: categories[0] || DEFAULT_CATEGORIES[0],
        base: '',
        markup: String(defaultMarkup),
        price: '',
        stock: '',
        sizeType: 'clothing',
        sizesText: SIZE_TYPE_DEFAULTS.clothing.join(', '),
        images: g.imageIndices
          .map((idx) => validUploaded[idx])
          .filter(Boolean)
          .slice(0, 8),
        colors: [],
      }));

      setQueue((prev) => [...prev, ...initialPlaceholders]);

      // Stage 3: Concurrent 1-item-per-request AI synthesis (3 workers, ~1.5s per call, 0 timeouts!)
      const knownCatPool = [...categories];
      let synthDone = 0;
      let synthFailed = 0;
      let nextGroupIdx = 0;
      const totalGroups = initialPlaceholders.length;
      setStageLabel(`Scanning products 0/${totalGroups}…`);

      const synthWorker = async () => {
        while (!abortRef.current) {
          const i = nextGroupIdx++;
          if (i >= totalGroups) break;
          const target = initialPlaceholders[i];
          const drafted = await synthesizeSingleGroupToDraft(
            target.tempId,
            target.images,
            groupedIndices[i].hintTitle,
            knownCatPool,
            target
          );
          if (drafted.synthError || isPlaceholderTitle(drafted.name)) {
            synthFailed++;
          }
          setQueue((prev) =>
            prev.map((q) => (q.tempId === target.tempId ? drafted : q))
          );
          synthDone++;
          setStageLabel(`Scanning products ${synthDone}/${totalGroups}…`);
        }
      };

      await Promise.all(
        Array.from(
          { length: Math.min(SYNTH_CONCURRENCY, totalGroups) },
          () => synthWorker()
        )
      );

      const failNote =
        failedUploads > 0 ? ` (${failedUploads} photo upload skipped)` : '';
      const retryNote =
        synthFailed > 0
          ? ` (${synthFailed} incomplete — tap Retry incomplete)`
          : '';
      notify(
        abortRef.current
          ? `Stopped after ${synthDone}/${totalGroups} products. Tap Retry incomplete anytime.`
          : `Staged ${totalGroups} product(s) from ${validUploaded.length} photos${failNote}${retryNote}.`,
        synthFailed > 0 ? 'info' : 'ok'
      );
    } finally {
      setStageLabel(null);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  /**
   * Re-runs AI analysis ONLY for incomplete/failed cards in the queue.
   * Already-completed products are completely untouched.
   */
  const handleRetryIncomplete = async () => {
    if (incompleteItems.length === 0 || isRunning) return;
    onToggleOpen(true);
    abortRef.current = false;

    const targets = [...incompleteItems];
    const knownCatPool = [...categories];
    let done = 0;
    let recovered = 0;
    let nextIdx = 0;
    setStageLabel(`Retrying 0/${targets.length} incomplete items…`);

    try {
      const worker = async () => {
        while (!abortRef.current) {
          const i = nextIdx++;
          if (i >= targets.length) break;
          const card = targets[i];
          const updated = await synthesizeSingleGroupToDraft(
            card.tempId,
            card.images,
            isPlaceholderTitle(card.name) ? 'Product' : card.name,
            knownCatPool,
            card
          );
          if (!updated.synthError && !isPlaceholderTitle(updated.name)) {
            recovered++;
          }
          setQueue((prev) =>
            prev.map((q) => (q.tempId === card.tempId ? updated : q))
          );
          done++;
          setStageLabel(`Retrying ${done}/${targets.length} incomplete items…`);
        }
      };

      await Promise.all(
        Array.from(
          { length: Math.min(SYNTH_CONCURRENCY, targets.length) },
          () => worker()
        )
      );

      notify(
        abortRef.current
          ? `Stopped retry after ${done}/${targets.length}.`
          : `Retried ${targets.length} item(s): ${recovered} ready to publish.`,
        recovered > 0 ? 'ok' : 'info'
      );
    } finally {
      setStageLabel(null);
    }
  };

  /**
   * Pairs photos from incomplete/ungrouped cards together (leaving already-complete cards untouched),
   * then runs 1-item-per-request AI analysis on the paired groups.
   */
  const handleRegroupIncomplete = async () => {
    if (incompleteItems.length < 2 || isRunning) return;
    onToggleOpen(true);
    abortRef.current = false;

    const incompleteIds = new Set(incompleteItems.map((it) => it.tempId));
    const incompleteImages: ProductImageEntry[] = [];
    for (const it of incompleteItems) {
      for (const img of it.images) {
        const u = getImageUrl(img);
        if (
          u &&
          !incompleteImages.some((existing) => getImageUrl(existing) === u)
        ) {
          incompleteImages.push(img);
        }
      }
    }

    if (incompleteImages.length === 0) return;

    try {
      setStageLabel(
        `Pairing ${incompleteImages.length} incomplete photos by design & colors…`
      );
      const grouped = await runSmartGrouping(incompleteImages);
      if (abortRef.current) {
        notify('Re-grouping cancelled.', 'info');
        return;
      }

      const defaultMarkup = settings.defaultMarkupPercent ?? 50;
      const regroupedPlaceholders: BulkDraftItem[] = grouped.map((g) => ({
        tempId: makeTempId(),
        name: g.hintTitle || 'Product',
        shortName: '',
        brand: '',
        cat: categories[0] || DEFAULT_CATEGORIES[0],
        base: '',
        markup: String(defaultMarkup),
        price: '',
        stock: '',
        sizeType: 'clothing',
        sizesText: SIZE_TYPE_DEFAULTS.clothing.join(', '),
        images: g.imageIndices
          .map((idx) => incompleteImages[idx])
          .filter(Boolean)
          .slice(0, 8),
        colors: [],
      }));

      // Keep completed cards 100% untouched; replace only the incomplete ones
      setQueue((prev) => [
        ...prev.filter((q) => !incompleteIds.has(q.tempId)),
        ...regroupedPlaceholders,
      ]);

      const knownCatPool = [...categories];
      let done = 0;
      let nextIdx = 0;
      const total = regroupedPlaceholders.length;
      setStageLabel(`Scanning ${total} paired product(s)…`);

      const worker = async () => {
        while (!abortRef.current) {
          const i = nextIdx++;
          if (i >= total) break;
          const target = regroupedPlaceholders[i];
          const drafted = await synthesizeSingleGroupToDraft(
            target.tempId,
            target.images,
            grouped[i].hintTitle,
            knownCatPool,
            target
          );
          setQueue((prev) =>
            prev.map((q) => (q.tempId === target.tempId ? drafted : q))
          );
          done++;
          setStageLabel(`Scanning paired products ${done}/${total}…`);
        }
      };

      await Promise.all(
        Array.from({ length: Math.min(SYNTH_CONCURRENCY, total) }, () =>
          worker()
        )
      );

      notify(
        `Re-paired ${incompleteImages.length} photos into ${total} product(s). Completed cards were left untouched.`,
        'ok'
      );
    } finally {
      setStageLabel(null);
    }
  };

  const handleRetrySingleCard = async (item: BulkDraftItem) => {
    if (item.images.length === 0 || isRunning || retryingItemId) return;
    setRetryingItemId(item.tempId);
    try {
      const knownCatPool = [...categories];
      const updated = await synthesizeSingleGroupToDraft(
        item.tempId,
        item.images,
        isPlaceholderTitle(item.name) ? 'Product' : item.name,
        knownCatPool,
        item
      );
      setQueue((prev) =>
        prev.map((q) => (q.tempId === item.tempId ? updated : q))
      );
      if (updated.synthError) {
        notify(updated.synthError, 'err');
      } else {
        notify(`Analyzed "${updated.name}".`, 'ok');
      }
    } finally {
      setRetryingItemId(null);
    }
  };

  const updateItem = (tempId: string, patch: Partial<BulkDraftItem>) => {
    setQueue((prev) =>
      prev.map((item) => (item.tempId === tempId ? { ...item, ...patch } : item))
    );
  };

  const handlePricingChange = (
    item: BulkDraftItem,
    field: 'base' | 'markup' | 'price',
    val: string
  ) => {
    if (field === 'base') {
      const auto = calcSellingMajor(
        Number(val),
        item.markup.trim() === '' ? 0 : Number(item.markup)
      );
      updateItem(item.tempId, {
        base: val,
        price: auto > 0 ? String(auto) : item.price,
      });
    } else if (field === 'markup') {
      const baseNum = Number(item.base);
      const auto =
        baseNum > 0 ? calcSellingMajor(baseNum, Number(val) || 0) : 0;
      updateItem(item.tempId, {
        markup: val,
        price: auto > 0 ? String(auto) : item.price,
      });
    } else {
      updateItem(item.tempId, { price: val });
    }
  };

  const handleMakeCover = (item: BulkDraftItem, imgIdx: number) => {
    if (imgIdx <= 0 || imgIdx >= item.images.length) return;
    const next = [...item.images];
    const [chosen] = next.splice(imgIdx, 1);
    next.unshift(chosen);
    updateItem(item.tempId, { images: next });
  };

  const handleRemovePhoto = (item: BulkDraftItem, imgIdx: number) => {
    const removedUrl = getImageUrl(item.images[imgIdx]);
    const nextImages = item.images.filter((_, i) => i !== imgIdx);
    const nextColors = item.colors.map((c) =>
      c.imageUrl === removedUrl ? { ...c, imageUrl: undefined } : c
    );
    updateItem(item.tempId, { images: nextImages, colors: nextColors });
  };

  const handleSplitPhotoToNewItem = (item: BulkDraftItem, imgIdx: number) => {
    if (item.images.length <= 1) return;
    const splitEntry = item.images[imgIdx];
    const splitUrl = getImageUrl(splitEntry);
    const matchingColors = item.colors.filter((c) => c.imageUrl === splitUrl);
    const remainingColors = item.colors.filter((c) => c.imageUrl !== splitUrl);

    const newCard: BulkDraftItem = {
      ...item,
      tempId: makeTempId(),
      name: `${item.name} (Variant)`,
      images: [splitEntry],
      colors: matchingColors.map((c) => ({ ...c })),
    };

    setQueue((prev) => {
      const idx = prev.findIndex((p) => p.tempId === item.tempId);
      const updatedCurr: BulkDraftItem = {
        ...item,
        images: item.images.filter((_, i) => i !== imgIdx),
        colors: remainingColors,
      };
      const out = [...prev];
      out[idx] = updatedCurr;
      out.splice(idx + 1, 0, newCard);
      return out;
    });
    notify('Split photo into its own staged product.', 'info');
  };

  const handleMergeInto = (sourceId: string, targetId: string) => {
    if (!targetId || sourceId === targetId) return;
    const src = queue.find((q) => q.tempId === sourceId);
    const dst = queue.find((q) => q.tempId === targetId);
    if (!src || !dst) return;

    const mergedImages = [...dst.images];
    for (const img of src.images) {
      const url = getImageUrl(img);
      if (
        mergedImages.length < 8 &&
        !mergedImages.some((existing) => getImageUrl(existing) === url)
      ) {
        mergedImages.push(img);
      }
    }
    const mergedColors = dedupeColors([...dst.colors, ...src.colors]);

    setQueue((prev) =>
      prev
        .filter((q) => q.tempId !== sourceId)
        .map((q) =>
          q.tempId === targetId
            ? { ...q, images: mergedImages, colors: mergedColors }
            : q
        )
    );
    notify(`Merged photos & colors into "${dst.name}".`, 'ok');
  };

  const handleFindWebColorsForItem = async (item: BulkDraftItem) => {
    if (item.images.length === 0) return;
    setSearchingWebId(item.tempId);
    try {
      const hydrated = await Promise.all(
        item.images.slice(0, 4).map((img) => getSynthInput(getImageUrl(img)))
      );
      const res = await adminAnalyzeProductColors({
        images: hydrated,
        name: item.name.trim() || undefined,
        brand: item.brand.trim() || undefined,
        cat: item.cat,
        includeWebSearch: true,
        webOnly: true,
        existingColors: item.colors.map((c) => ({ name: c.name, hex: c.hex })),
      });

      const found = (res.colors || []).filter((c) => c.imageUrl);
      if (found.length === 0) {
        notify(
          'No additional watermark-clean web colorways found for this item.',
          'info'
        );
        return;
      }

      const nextImages = [...item.images];
      const additions: ProductColor[] = [];

      for (const c of found) {
        let finalUrl = c.imageUrl!;
        if (
          finalUrl.startsWith('http') &&
          !finalUrl.includes('res.cloudinary.com') &&
          isCloudinaryConfigured()
        ) {
          try {
            const uploaded = await uploadRemoteDataUrlToCloudinary(
              finalUrl,
              `${item.name || 'item'}-${c.name}`
            );
            finalUrl = uploaded.url;
          } catch {
            // keep original URL if remote re-upload fails
          }
        }
        if (
          nextImages.length < 8 &&
          !nextImages.some((existing) => getImageUrl(existing) === finalUrl)
        ) {
          nextImages.push({ url: finalUrl });
        }
        additions.push({
          name: c.name,
          hex: normalizeHexColor(c.hex),
          imageUrl: finalUrl,
          source: 'web',
        });
      }

      updateItem(item.tempId, {
        images: nextImages,
        colors: dedupeColors([...item.colors, ...additions]),
      });
      notify(`Added ${additions.length} web colorway(s) to "${item.name}".`, 'ok');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Web color search failed.', 'err');
    } finally {
      setSearchingWebId(null);
    }
  };

  const toCreatePayload = (
    item: BulkDraftItem,
    status: ProductStatus
  ): BulkCreateProductPayload => {
    const cleanName = item.name.trim() || 'Untitled product';
    const priceCents = majorToCents(Number(item.price));
    const costCents =
      item.base.trim() === '' ? null : majorToCents(Number(item.base));
    const markupPercent =
      item.markup.trim() === ''
        ? null
        : Math.max(0, Number(item.markup) || 0);
    const stockQty =
      item.stock.trim() === ''
        ? null
        : Math.max(0, Math.round(Number(item.stock) || 0));

    const rawSizes =
      item.sizeType === 'none'
        ? null
        : parseSizesInput(item.sizesText).length > 0
          ? normalizeNigerianSizes(
              parseSizesInput(item.sizesText),
              item.sizeType
            ).sizes
          : SIZE_TYPE_DEFAULTS[item.sizeType];

    const cleanColors = dedupeColors(item.colors).map(
      ({ name, hex, imageUrl }) => ({
        name,
        hex,
        ...(imageUrl ? { imageUrl } : {}),
      })
    );

    return {
      name: cleanName,
      shortName: item.shortName.trim(),
      brand: item.brand.trim(),
      slug: slugifyProductName(cleanName),
      status,
      cat: sanitizeCategoryName(item.cat) || categories[0] || DEFAULT_CATEGORIES[0],
      priceCents,
      costCents,
      markupPercent,
      stockQty,
      outOfStock: false,
      images: item.images.slice(0, 8),
      description: '',
      sizeType: item.sizeType,
      sizes: rawSizes,
      colors: cleanColors.length > 0 ? cleanColors : null,
    };
  };

  const validateForStatus = (
    items: BulkDraftItem[],
    status: ProductStatus
  ): string | null => {
    for (const item of items) {
      if (!item.name.trim()) {
        return 'Every product needs a name before saving.';
      }
      if (status === 'published') {
        if (item.images.length === 0) {
          return `"${item.name}" needs at least 1 photo before publishing.`;
        }
        if (majorToCents(Number(item.price)) <= 0) {
          return `Set a selling price on "${item.name}" before publishing (or tap Retry incomplete / Save draft).`;
        }
      }
    }
    return null;
  };

  const handleSaveSingle = async (
    item: BulkDraftItem,
    status: ProductStatus
  ) => {
    const errMsg = validateForStatus([item], status);
    if (errMsg) {
      notify(errMsg, 'err');
      return;
    }
    setBusyItemId(item.tempId);
    try {
      const payload = toCreatePayload(item, status);
      const res = await adminBulkCreateProducts([payload]);
      setQueue((prev) => prev.filter((q) => q.tempId !== item.tempId));
      await onRefresh();
      notify(
        `${status === 'published' ? 'Published' : 'Saved draft'} "${item.name}"${res.addedCategories.length ? ` · Added category: ${res.addedCategories.join(', ')}` : ''}.`,
        'ok'
      );
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not save product.', 'err');
    } finally {
      setBusyItemId(null);
    }
  };

  const handleSaveAll = async (status: ProductStatus) => {
    if (queue.length === 0) return;
    const errMsg = validateForStatus(queue, status);
    if (errMsg) {
      notify(errMsg, 'err');
      return;
    }

    setSavingAllMode(status);
    try {
      const payloads = queue.map((item) => toCreatePayload(item, status));
      const res = await adminBulkCreateProducts(payloads);
      setQueue([]);
      onToggleOpen(false);
      await onRefresh();
      notify(
        `${status === 'published' ? 'Published' : 'Saved as draft'} ${res.products.length} product(s)${res.addedCategories.length ? ` · Added categories: ${res.addedCategories.join(', ')}` : ''}.`,
        'ok'
      );
    } catch (err) {
      notify(
        err instanceof Error ? err.message : 'Could not save bulk products.',
        'err'
      );
    } finally {
      setSavingAllMode(null);
    }
  };

  if (!open && queue.length === 0) return null;

  const totalPhotos = queue.reduce((sum, item) => sum + item.images.length, 0);

  return (
    <div className="sw-arow mt-3">
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-2.5">
        <div className="min-w-0">
          <b className="flex items-center gap-1.5 text-sm">
            <Images size={15} className="text-[var(--accent)]" />
            <span>Bulk Product Upload &amp; Review</span>
          </b>
          <div className="text-xs text-[var(--muted)]">
            Upload up to {MAX_BULK_IMAGES} images at once · AI pairs same items in
            different colors and pre-fills pricing, categories &amp; swatches
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            multiple
            className="hidden"
            onChange={(e) => handleFilesSelected(e.target.files)}
          />

          {stageLabel ? (
            <button
              type="button"
              onClick={() => {
                abortRef.current = true;
              }}
              className="sw-admx text-[#D6453D]!"
            >
              <Loader2 size={13} className="animate-spin" />
              <span>{stageLabel} · Stop</span>
            </button>
          ) : (
            <button
              type="button"
              disabled={isRunning}
              onClick={() => fileInputRef.current?.click()}
              className="sw-admp whitespace-nowrap"
            >
              <Upload size={13} />
              <span>
                {queue.length > 0 ? 'Add more images' : 'Upload up to 50 images'}
              </span>
            </button>
          )}

          {open && (
            <button
              type="button"
              onClick={() => onToggleOpen(false)}
              className="sw-admx"
              aria-label="Hide bulk upload panel"
            >
              <X size={13} />
            </button>
          )}
        </div>
      </div>

      {queue.length > 0 && (
        <>
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--line)] pt-3">
            <div className="text-xs font-medium text-[var(--ink)]">
              {queue.length} product{queue.length === 1 ? '' : 's'} ·{' '}
              {totalPhotos} photo{totalPhotos === 1 ? '' : 's'}
              {incompleteItems.length > 0
                ? ` · ${completedCount} ready · ${incompleteItems.length} incomplete`
                : ' · All ready to approve'}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {incompleteItems.length > 0 && (
                <>
                  <button
                    type="button"
                    disabled={isRunning}
                    onClick={handleRetryIncomplete}
                    className="sw-admp whitespace-nowrap"
                  >
                    <RotateCw size={13} />
                    <span>Retry incomplete ({incompleteItems.length})</span>
                  </button>

                  {incompleteItems.length >= 2 && (
                    <button
                      type="button"
                      disabled={isRunning}
                      onClick={handleRegroupIncomplete}
                      className="sw-admx whitespace-nowrap"
                    >
                      <Layers size={13} />
                      <span>Re-pair incomplete</span>
                    </button>
                  )}
                </>
              )}

              <button
                type="button"
                disabled={isRunning}
                onClick={() => handleSaveAll('published')}
                className={`${incompleteItems.length === 0 ? 'sw-admp' : 'sw-admx'} whitespace-nowrap`}
              >
                {savingAllMode === 'published' ? (
                  <Loader2 size={13} className="animate-spin" />
                ) : (
                  <Check size={13} />
                )}
                <span>Approve &amp; publish all ({queue.length})</span>
              </button>

              <button
                type="button"
                disabled={isRunning}
                onClick={() => handleSaveAll('draft')}
                className="sw-admx whitespace-nowrap"
              >
                {savingAllMode === 'draft'
                  ? 'Saving drafts…'
                  : 'Save all as draft'}
              </button>

              <button
                type="button"
                disabled={isRunning}
                onClick={() => {
                  if (!confirmClearAll) {
                    setConfirmClearAll(true);
                    return;
                  }
                  setQueue([]);
                  setConfirmClearAll(false);
                }}
                onBlur={() => setConfirmClearAll(false)}
                className="sw-admx text-[#D6453D]! whitespace-nowrap"
              >
                {confirmClearAll ? 'Tap again to clear' : 'Dismiss all'}
              </button>
            </div>
          </div>

          <div className="mt-3 grid gap-3">
            {queue.map((item, idx) => {
              const cardRetrying = retryingItemId === item.tempId;
              const cardBusy =
                busyItemId === item.tempId ||
                savingAllMode !== null ||
                searchingWebId === item.tempId ||
                cardRetrying ||
                Boolean(stageLabel);
              const incomplete = isIncompleteBulkItem(item);
              const isNewCat =
                item.cat.trim() !== '' &&
                !categories.some(
                  (c) => c.toLowerCase() === item.cat.trim().toLowerCase()
                );
              const imgUrls = item.images.map(getImageUrl).filter(Boolean);
              const parsedSizes = parseSizesInput(item.sizesText);

              return (
                <div
                  key={item.tempId}
                  className="rounded-xl border border-[var(--line)] bg-[var(--bg)] p-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2 text-xs text-[var(--muted)]">
                      <span className="font-bold text-[var(--ink)]">
                        #{idx + 1}
                      </span>
                      <span>
                        · {item.images.length} photo
                        {item.images.length === 1 ? '' : 's'}
                        {item.colors.length > 0
                          ? ` · ${item.colors.length} color${item.colors.length === 1 ? '' : 's'}`
                          : ''}
                        {incomplete ? ' · Needs AI scan or price' : ' · Ready'}
                      </span>
                      {isNewCat && (
                        <span className="font-semibold text-[var(--accent)]">
                          · New category &ldquo;{item.cat}&rdquo;
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        disabled={cardBusy || item.images.length === 0}
                        onClick={() => handleRetrySingleCard(item)}
                        className="sw-admx px-2! py-1! text-xs! whitespace-nowrap"
                      >
                        {cardRetrying ? (
                          <Loader2 size={12} className="animate-spin" />
                        ) : (
                          <RotateCw size={12} />
                        )}
                        <span>Retry AI</span>
                      </button>

                      {queue.length > 1 && (
                        <select
                          aria-label={`Merge product ${idx + 1} into another product`}
                          value=""
                          disabled={cardBusy}
                          onChange={(e) => {
                            if (e.target.value) {
                              handleMergeInto(item.tempId, e.target.value);
                            }
                          }}
                          className="sw-si h-8! max-w-[165px] py-1! text-xs!"
                        >
                          <option value="">Merge into…</option>
                          {queue.map((other, oIdx) =>
                            other.tempId !== item.tempId ? (
                              <option key={other.tempId} value={other.tempId}>
                                #{oIdx + 1} {other.name || 'Untitled'}
                              </option>
                            ) : null
                          )}
                        </select>
                      )}

                      <button
                        type="button"
                        disabled={cardBusy}
                        onClick={() =>
                          setQueue((prev) =>
                            prev.filter((q) => q.tempId !== item.tempId)
                          )
                        }
                        className="sw-admx px-2! py-1! text-[#D6453D]!"
                        aria-label="Remove staged product"
                      >
                        <X size={13} />
                      </button>
                    </div>
                  </div>

                  {item.synthError && (
                    <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-lg bg-[#E0B84A]/15 px-2.5 py-1.5 text-xs text-[#9A7409]">
                      <span>AI note: {item.synthError}</span>
                    </div>
                  )}

                  {/* Grouped Photos Strip */}
                  {item.images.length > 0 && (
                    <div className="mt-2.5 flex flex-wrap gap-2">
                      {item.images.map((entry, imgIdx) => {
                        const url = getImageUrl(entry);
                        const linkedColor = item.colors.find(
                          (c) => c.imageUrl === url
                        );
                        return (
                          <div
                            key={`${url}-${imgIdx}`}
                            className="group relative flex flex-col items-center gap-1 rounded-lg border border-[var(--line)] bg-[var(--card)] p-1.5"
                          >
                            <div className="relative h-20 w-20 overflow-hidden rounded-md bg-black/5">
                              <img
                                src={url}
                                alt=""
                                referrerPolicy="no-referrer"
                                className="h-full w-full object-cover"
                              />
                              {imgIdx === 0 && (
                                <span className="absolute bottom-1 left-1 rounded bg-black/75 px-1.5 py-0.5 text-[10px] font-bold text-white">
                                  Cover
                                </span>
                              )}
                              {linkedColor && (
                                <span
                                  title={linkedColor.name}
                                  className="absolute right-1 bottom-1 h-3.5 w-3.5 rounded-full border border-white shadow"
                                  style={{
                                    backgroundColor: normalizeHexColor(
                                      linkedColor.hex
                                    ),
                                  }}
                                />
                              )}
                            </div>

                            <div className="flex items-center gap-1">
                              {imgIdx > 0 && (
                                <button
                                  type="button"
                                  disabled={cardBusy}
                                  onClick={() => handleMakeCover(item, imgIdx)}
                                  title="Make cover photo"
                                  className="rounded border border-[var(--line)] px-1.5 py-0.5 text-[10px] text-[var(--muted)] hover:text-[var(--ink)]"
                                >
                                  <ArrowLeft size={10} />
                                </button>
                              )}
                              {item.images.length > 1 && (
                                <button
                                  type="button"
                                  disabled={cardBusy}
                                  onClick={() =>
                                    handleSplitPhotoToNewItem(item, imgIdx)
                                  }
                                  title="Split into separate product"
                                  className="rounded border border-[var(--line)] px-1.5 py-0.5 text-[10px] text-[var(--muted)] hover:text-[var(--ink)]"
                                >
                                  <Scissors size={10} />
                                </button>
                              )}
                              <button
                                type="button"
                                disabled={cardBusy}
                                onClick={() => handleRemovePhoto(item, imgIdx)}
                                title="Remove photo"
                                className="rounded border border-[var(--line)] px-1.5 py-0.5 text-[10px] text-[#D6453D]"
                              >
                                <X size={10} />
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {/* Editable Fields Grid */}
                  <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
                    <div className="sm:col-span-2">
                      <label className="mb-0.5 block text-[11px] font-semibold text-[var(--muted)]">
                        Product name
                      </label>
                      <input
                        type="text"
                        value={item.name}
                        onChange={(e) =>
                          updateItem(item.tempId, { name: e.target.value })
                        }
                        placeholder="e.g. Vintage Printed Polo"
                        className="sw-si h-9!"
                      />
                    </div>

                    <div>
                      <label className="mb-0.5 block text-[11px] font-semibold text-[var(--muted)]">
                        Brand
                      </label>
                      <input
                        type="text"
                        value={item.brand}
                        onChange={(e) =>
                          updateItem(item.tempId, { brand: e.target.value })
                        }
                        placeholder="Optional brand"
                        className="sw-si h-9!"
                      />
                    </div>

                    <div>
                      <label className="mb-0.5 block text-[11px] font-semibold text-[var(--muted)]">
                        Category
                      </label>
                      <input
                        type="text"
                        list={`bulk-cats-${item.tempId}`}
                        value={item.cat}
                        onChange={(e) =>
                          updateItem(item.tempId, { cat: e.target.value })
                        }
                        placeholder="Category"
                        className="sw-si h-9!"
                      />
                      <datalist id={`bulk-cats-${item.tempId}`}>
                        {categories.map((c) => (
                          <option key={c} value={c} />
                        ))}
                      </datalist>
                    </div>

                    <div>
                      <label className="mb-0.5 block text-[11px] font-semibold text-[var(--muted)]">
                        Cost ({settings.currency})
                      </label>
                      <input
                        type="number"
                        min="0"
                        value={item.base}
                        onChange={(e) =>
                          handlePricingChange(item, 'base', e.target.value)
                        }
                        placeholder="0"
                        className="sw-si h-9!"
                      />
                    </div>

                    <div>
                      <label className="mb-0.5 block text-[11px] font-semibold text-[var(--muted)]">
                        Markup %
                      </label>
                      <input
                        type="number"
                        min="0"
                        value={item.markup}
                        onChange={(e) =>
                          handlePricingChange(item, 'markup', e.target.value)
                        }
                        placeholder="50"
                        className="sw-si h-9!"
                      />
                    </div>

                    <div>
                      <label className="mb-0.5 block text-[11px] font-semibold text-[var(--muted)]">
                        Selling price ({settings.currency})
                      </label>
                      <input
                        type="number"
                        min="0"
                        value={item.price}
                        onChange={(e) =>
                          handlePricingChange(item, 'price', e.target.value)
                        }
                        placeholder="Required to publish"
                        className="sw-si h-9!"
                      />
                    </div>

                    <div>
                      <label className="mb-0.5 block text-[11px] font-semibold text-[var(--muted)]">
                        Stock qty
                      </label>
                      <input
                        type="number"
                        min="0"
                        value={item.stock}
                        onChange={(e) =>
                          updateItem(item.tempId, { stock: e.target.value })
                        }
                        placeholder="Unlimited"
                        className="sw-si h-9!"
                      />
                    </div>
                  </div>

                  {/* Sizes Row */}
                  <div className="mt-2.5 flex flex-wrap items-center gap-2">
                    <select
                      aria-label="Size type"
                      value={item.sizeType}
                      onChange={(e) => {
                        const st = e.target.value as SizeType;
                        updateItem(item.tempId, {
                          sizeType: st,
                          sizesText:
                            st === 'none'
                              ? ''
                              : SIZE_TYPE_DEFAULTS[st].join(', '),
                        });
                      }}
                      className="sw-si h-8! w-auto! py-1! text-xs!"
                    >
                      <option value="clothing">Clothing (M–XXXXL)</option>
                      <option value="shoes">Shoes (38–46)</option>
                      <option value="none">No sizes</option>
                    </select>

                    {item.sizeType === 'clothing' && (
                      <div className="flex flex-wrap items-center gap-1">
                        {CLOTHING_SIZE_OPTIONS.map((sz) => {
                          const active = parsedSizes.includes(sz);
                          return (
                            <button
                              key={sz}
                              type="button"
                              onClick={() => {
                                const next = active
                                  ? parsedSizes.filter((s) => s !== sz)
                                  : CLOTHING_SIZE_OPTIONS.filter(
                                      (opt) =>
                                        opt === sz || parsedSizes.includes(opt)
                                    );
                                updateItem(item.tempId, {
                                  sizesText: next.join(', '),
                                });
                              }}
                              className={`rounded-md border px-2 py-0.5 text-[11px] font-semibold ${
                                active
                                  ? 'border-[var(--accent)] bg-[var(--accent)]/12 text-[var(--ink)]'
                                  : 'border-[var(--line)] text-[var(--muted)]'
                              }`}
                            >
                              {sz}
                            </button>
                          );
                        })}
                      </div>
                    )}

                    {item.sizeType !== 'none' && (
                      <input
                        type="text"
                        value={item.sizesText}
                        onChange={(e) =>
                          updateItem(item.tempId, { sizesText: e.target.value })
                        }
                        placeholder="Comma-separated sizes"
                        aria-label="Sizes"
                        className="sw-si h-8! min-w-[140px] flex-1 py-1! text-xs!"
                      />
                    )}
                  </div>

                  {/* Paired Color Swatches */}
                  <div className="mt-2.5 border-t border-[var(--line)]/60 pt-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold text-[var(--muted)]">
                        Colors &amp; matched photos ({item.colors.length})
                      </span>

                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          disabled={cardBusy || item.images.length === 0}
                          onClick={() => handleFindWebColorsForItem(item)}
                          className="sw-admx px-2! py-1! text-xs!"
                        >
                          {searchingWebId === item.tempId ? (
                            <Loader2 size={12} className="animate-spin" />
                          ) : (
                            <Globe size={12} />
                          )}
                          <span>Find web colors</span>
                        </button>

                        <button
                          type="button"
                          disabled={cardBusy || item.colors.length >= 20}
                          onClick={() =>
                            updateItem(item.tempId, {
                              colors: [
                                ...item.colors,
                                {
                                  name: '',
                                  hex: '#111827',
                                  ...(imgUrls[0] ? { imageUrl: imgUrls[0] } : {}),
                                },
                              ],
                            })
                          }
                          className="sw-admx px-2! py-1! text-xs!"
                        >
                          <Plus size={12} />
                          <span>Add color</span>
                        </button>
                      </div>
                    </div>

                    {item.colors.length > 0 && (
                      <div className="mt-2 flex flex-wrap gap-2">
                        {item.colors.map((c, cIdx) => (
                          <div
                            key={`${cIdx}-${c.name}`}
                            className="flex flex-wrap items-center gap-1.5 rounded-lg border border-[var(--line)] bg-[var(--card)] px-2 py-1.5"
                          >
                            <input
                              type="color"
                              value={normalizeHexColor(c.hex)}
                              aria-label={`Color swatch for ${c.name || 'variant'}`}
                              onChange={(e) => {
                                const next = [...item.colors];
                                next[cIdx] = {
                                  ...next[cIdx],
                                  hex: normalizeHexColor(e.target.value),
                                };
                                updateItem(item.tempId, { colors: next });
                              }}
                              className="h-6 w-6 cursor-pointer rounded-full border border-black/15 bg-transparent p-0"
                            />
                            <input
                              type="text"
                              value={c.name}
                              placeholder="Color"
                              onChange={(e) => {
                                const next = [...item.colors];
                                next[cIdx] = {
                                  ...next[cIdx],
                                  name: e.target.value,
                                };
                                updateItem(item.tempId, { colors: next });
                              }}
                              className="sw-si h-7! w-[96px]! py-0.5! text-xs!"
                            />

                            {imgUrls.length > 0 && (
                              <div className="flex items-center gap-1">
                                {imgUrls.map((u, imgIdx) => {
                                  const selected = c.imageUrl === u;
                                  return (
                                    <button
                                      key={`${u}-${imgIdx}`}
                                      type="button"
                                      onClick={() => {
                                        const next = [...item.colors];
                                        next[cIdx] = {
                                          ...next[cIdx],
                                          imageUrl: selected ? undefined : u,
                                        };
                                        updateItem(item.tempId, { colors: next });
                                      }}
                                      aria-label={`Match photo ${imgIdx + 1}`}
                                      aria-pressed={selected}
                                      className={`h-6 w-6 overflow-hidden rounded border transition ${
                                        selected
                                          ? 'border-[var(--accent)] ring-1 ring-[var(--accent)]'
                                          : 'border-transparent opacity-55 hover:opacity-100'
                                      }`}
                                    >
                                      <img
                                        src={u}
                                        alt=""
                                        referrerPolicy="no-referrer"
                                        className="h-full w-full object-cover"
                                      />
                                    </button>
                                  );
                                })}
                              </div>
                            )}

                            <button
                              type="button"
                              onClick={() =>
                                updateItem(item.tempId, {
                                  colors: item.colors.filter((_, i) => i !== cIdx),
                                })
                              }
                              aria-label="Remove color"
                              className="text-[#D6453D]"
                            >
                              <X size={12} />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Card Footer Approval */}
                  <div className="mt-3 flex flex-wrap items-center justify-end gap-2 border-t border-[var(--line)]/60 pt-2.5">
                    <button
                      type="button"
                      disabled={cardBusy}
                      onClick={() => handleSaveSingle(item, 'draft')}
                      className="sw-admx whitespace-nowrap"
                    >
                      Save draft
                    </button>

                    <button
                      type="button"
                      disabled={cardBusy}
                      onClick={() => handleSaveSingle(item, 'published')}
                      className="sw-admp whitespace-nowrap"
                    >
                      {busyItemId === item.tempId ? (
                        <Loader2 size={13} className="animate-spin" />
                      ) : (
                        <Check size={13} />
                      )}
                      <span>Approve &amp; publish</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}
