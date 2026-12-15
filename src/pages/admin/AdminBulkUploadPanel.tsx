import {
  ArrowLeft,
  Check,
  Globe,
  Images,
  Loader2,
  Plus,
  Scissors,
  Upload,
  X,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import {
  adminAnalyzeProductColors,
  adminBulkCreateProducts,
  adminBulkGroupImages,
  adminBulkSynthesizeGroups,
  type BulkCreateProductPayload,
} from '../../lib/api';
import {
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
const SYNTH_BATCH_SIZE = 3;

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

function loadStoredQueue(): BulkDraftItem[] {
  try {
    const raw = localStorage.getItem(BULK_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is BulkDraftItem =>
        Boolean(item && typeof item === 'object' && typeof item.tempId === 'string' && Array.isArray(item.images))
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
  const [searchingWebId, setSearchingWebId] = useState<string | null>(null);
  const [confirmClearAll, setConfirmClearAll] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const abortRef = useRef(false);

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

  const isRunning = stageLabel !== null || savingAllMode !== null;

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
      // Stage 1: Concurrent Cloudinary uploads (concurrency = 4)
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
            const res = await uploadToCloudinary(clipped[i], {
              folder: 'silvwears/products',
              maxDim: 1200,
              quality: 0.85,
            });
            uploaded[i] = res;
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
        notify('Could not upload photos to Cloudinary. Check connection and try again.', 'err');
        return;
      }

      // Stage 2: Global AI grouping across all uploaded photos
      setStageLabel(
        `Grouping ${validUploaded.length} photos by product design & colors…`
      );

      let groupedIndices: Array<{ imageIndices: number[]; hintTitle: string }>;
      try {
        const res = await adminBulkGroupImages(
          validUploaded.map((img) => ({ imageUrl: img.url }))
        );
        groupedIndices = res.groups;
      } catch (err) {
        // Fallback: if grouping fails due to transient issue, don't lose uploaded photos
        notify(
          `${err instanceof Error ? err.message : 'Grouping failed'} — falling back to 1 photo per item so you can review manually.`,
          'info'
        );
        groupedIndices = validUploaded.map((_, idx) => ({
          imageIndices: [idx],
          hintTitle: 'Product',
        }));
      }

      if (abortRef.current) {
        notify('Bulk upload cancelled.', 'info');
        return;
      }

      // Stage 3: Synthesize each product group in chunks of 3
      const knownCatPool = [...categories];
      const defaultMarkup = settings.defaultMarkupPercent ?? 50;
      let synthDone = 0;
      const totalGroups = groupedIndices.length;

      for (let start = 0; start < totalGroups; start += SYNTH_BATCH_SIZE) {
        if (abortRef.current) break;

        const chunk = groupedIndices.slice(start, start + SYNTH_BATCH_SIZE);
        setStageLabel(
          `Scanning product ${Math.min(synthDone + chunk.length, totalGroups)}/${totalGroups}…`
        );

        const payloadGroups = chunk.map((g) => ({
          images: g.imageIndices
            .map((idx) => validUploaded[idx]?.url)
            .filter(Boolean)
            .slice(0, 8)
            .map((imageUrl) => ({ imageUrl })),
          hintTitle: g.hintTitle,
        }));

        let items: Array<{
          index: number;
          result?: {
            name: string;
            short_name?: string;
            brand: string;
            category: string;
            base_price: number;
            size_type: SizeType;
            sizes: string[];
            colors?: ProductColor[];
          };
          error?: string;
        }> = [];

        try {
          const res = await adminBulkSynthesizeGroups({
            groups: payloadGroups,
            brands: knownBrands,
            categories: knownCatPool,
            tone: settings.aiTone || DEFAULT_AI_TONE,
            currency: settings.currency || 'NGN',
          });
          items = res.items;
        } catch (err) {
          const errMsg =
            err instanceof Error ? err.message : 'AI analysis failed';
          items = chunk.map((_, idx) => ({ index: idx, error: errMsg }));
        }

        const newDrafts: BulkDraftItem[] = chunk.map((g, localIdx) => {
          const imgs: ProductImageEntry[] = g.imageIndices
            .map((idx) => validUploaded[idx])
            .filter(Boolean)
            .slice(0, 8);
          const outcome = items.find((it) => it.index === localIdx);
          const ai = outcome?.result;

          if (!ai) {
            return {
              tempId: makeTempId(),
              name: g.hintTitle || 'Untitled product',
              shortName: '',
              brand: '',
              cat: knownCatPool[0] || DEFAULT_CATEGORIES[0],
              base: '',
              markup: String(defaultMarkup),
              price: '',
              stock: '',
              sizeType: 'clothing',
              sizesText: SIZE_TYPE_DEFAULTS.clothing.join(', '),
              images: imgs,
              colors: [],
              synthError: outcome?.error || 'Fill in product details manually.',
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
            tempId: makeTempId(),
            name: ai.name || g.hintTitle || 'New product',
            shortName: (ai.short_name || '').slice(0, 60),
            brand: (ai.brand || '').slice(0, 80),
            cat: finalCat,
            base: baseNum > 0 ? String(baseNum) : '',
            markup: String(defaultMarkup),
            price: selling > 0 ? String(selling) : '',
            stock: '',
            sizeType: ai.size_type || 'clothing',
            sizesText: normSizes.join(', '),
            images: imgs,
            colors: Array.isArray(ai.colors) ? dedupeColors(ai.colors) : [],
          };
        });

        setQueue((prev) => [...prev, ...newDrafts]);
        synthDone += chunk.length;
      }

      const failNote =
        failedUploads > 0 ? ` (${failedUploads} photo upload skipped)` : '';
      notify(
        abortRef.current
          ? `Stopped after ${synthDone} product(s). Review staged cards below.`
          : `Staged ${totalGroups} product(s) from ${validUploaded.length} photos${failNote}. Review and approve below.`,
        'ok'
      );
    } finally {
      setStageLabel(null);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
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
      const res = await adminAnalyzeProductColors({
        images: item.images.slice(0, 4).map((img) => ({
          imageUrl: getImageUrl(img),
        })),
        name: item.name.trim() || undefined,
        brand: item.brand.trim() || undefined,
        cat: item.cat,
        includeWebSearch: true,
        webOnly: true,
        existingColors: item.colors.map((c) => ({ name: c.name, hex: c.hex })),
      });

      const found = (res.colors || []).filter((c) => c.imageUrl);
      if (found.length === 0) {
        notify('No additional watermark-clean web colorways found for this item.', 'info');
        return;
      }

      // Rehost found web color images into Cloudinary + attach up to 8 images total
      const nextImages = [...item.images];
      const additions: ProductColor[] = [];

      for (const c of found) {
        let finalUrl = c.imageUrl!;
        if (finalUrl.startsWith('http') && !finalUrl.includes('res.cloudinary.com') && isCloudinaryConfigured()) {
          try {
            const uploaded = await uploadRemoteDataUrlToCloudinary(
              finalUrl,
              `${item.name || 'item'}-${c.name}`
            );
            finalUrl = uploaded.url;
          } catch {
            // keep original URL if Cloudinary fetch blocked by CORS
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
          return `Set a selling price on "${item.name}" before publishing (or save it as draft).`;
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
              {queue.length} product{queue.length === 1 ? '' : 's'} ready ·{' '}
              {totalPhotos} photo{totalPhotos === 1 ? '' : 's'} grouped
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={isRunning}
                onClick={() => handleSaveAll('published')}
                className="sw-admp whitespace-nowrap"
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
              const cardBusy =
                busyItemId === item.tempId ||
                savingAllMode !== null ||
                searchingWebId === item.tempId;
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
                      </span>
                      {isNewCat && (
                        <span className="font-semibold text-[var(--accent)]">
                          · New category &ldquo;{item.cat}&rdquo;
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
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
                    <div className="mt-2 rounded-lg bg-[#E0B84A]/15 px-2.5 py-1.5 text-xs text-[#9A7409]">
                      AI note: {item.synthError}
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
