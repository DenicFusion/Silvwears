import {
  Check,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Globe,
  ImagePlus,
  Images,
  Loader2,
  Palette,
  Plus,
  Sparkles,
  Wand2,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  adminAddCategory,
  adminAnalyzeProductColors,
  adminApproveProductColors,
  adminCreateProduct,
  adminDeleteProduct,
  adminDismissProductColors,
  adminFetchImageData,
  adminRemoveWatermark,
  adminScanStoreColors,
  adminSynthesizeProduct,
  adminUpdateProduct,
} from '../../lib/api';
import { AdminBulkUploadPanel } from './AdminBulkUploadPanel';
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
  getProductSizes,
  normalizeNigerianSizes,
  SIZE_TYPE_DEFAULTS,
  slugifyProductName,
} from '../../shared/defaults';
import {
  centsToMajor,
  formatMoney,
  getImageUrl,
  majorToCents,
  normalizeHexColor,
  sanitizeCategoryName,
  type Category,
  type Product,
  type ProductColor,
  type ProductImageEntry,
  type ProductStatus,
  type SizeType,
  type StorePublicSettings,
} from '../../shared/types';

export type AdminToastTone = 'ok' | 'err' | 'info';

interface AdminProductsTabProps {
  products: Product[];
  settings: StorePublicSettings;
  onRefresh: () => Promise<void>;
  onMessage: (msg: string) => void;
  onToast?: (msg: string, tone?: AdminToastTone) => void;
}

interface EditorDraft {
  id: string | null;
  name: string;
  shortName: string;
  brand: string;
  slug: string;
  slugAuto: boolean;
  status: ProductStatus;
  cat: Category;
  base: string;
  markup: string;
  price: string;
  stock: string;
  description: string;
  sizeType: SizeType;
  sizesText: string;
  outOfStock: boolean;
  images: ProductImageEntry[];
  colors: ProductColor[];
  aiDetectedColors: ProductColor[] | null;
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

function countWords(text: string): number {
  const clean = text.trim();
  if (!clean) return 0;
  return clean.split(/\s+/).length;
}

function calcSellingMajor(baseVal: number, markupPct: number): number {
  if (!Number.isFinite(baseVal) || baseVal <= 0) return 0;
  const pct = Number.isFinite(markupPct) && markupPct >= 0 ? markupPct : 0;
  return Math.round(baseVal * (1 + pct / 100) * 100) / 100;
}

function buildNewDraft(settings: StorePublicSettings): EditorDraft {
  const defaultMarkup = settings.defaultMarkupPercent ?? 50;
  return {
    id: null,
    name: '',
    shortName: '',
    brand: '',
    slug: '',
    slugAuto: true,
    status: 'draft',
    cat: settings.categories?.[0] || DEFAULT_CATEGORIES[0],
    base: '',
    markup: String(defaultMarkup),
    price: '',
    stock: '',
    description: '',
    sizeType: 'clothing',
    sizesText: SIZE_TYPE_DEFAULTS.clothing.join(', '),
    outOfStock: false,
    images: [],
    colors: [],
    aiDetectedColors: null,
  };
}

function buildEditDraft(
  product: Product,
  settings: StorePublicSettings
): EditorDraft {
  const defaultMarkup = settings.defaultMarkupPercent ?? 50;
  const derivedMarkup =
    product.markupPercent != null
      ? product.markupPercent
      : product.costCents != null &&
          product.costCents > 0 &&
          product.priceCents >= product.costCents
        ? Math.round(
            ((product.priceCents - product.costCents) / product.costCents) * 100
          )
        : defaultMarkup;

  const inferredSizeType: SizeType =
    product.sizeType ||
    (Array.isArray(product.sizes) && product.sizes.length > 0
      ? 'clothing'
      : 'none');

  const resolvedSizes =
    inferredSizeType === 'none' ? [] : getProductSizes(product);

  return {
    id: product.id,
    name: product.name,
    shortName: product.shortName || '',
    brand: product.brand || '',
    slug: product.slug || slugifyProductName(product.name),
    slugAuto: !product.slug,
    status: product.status === 'draft' ? 'draft' : 'published',
    cat: product.cat,
    base:
      product.costCents != null ? String(centsToMajor(product.costCents)) : '',
    markup: String(derivedMarkup),
    price:
      product.priceCents > 0 ? String(centsToMajor(product.priceCents)) : '',
    stock: product.stockQty != null ? String(product.stockQty) : '',
    description: product.description || '',
    sizeType: inferredSizeType,
    sizesText: resolvedSizes.join(', '),
    outOfStock: Boolean(product.outOfStock),
    images: Array.isArray(product.images) ? [...product.images] : [],
    colors: Array.isArray(product.colors)
      ? product.colors.map((c) => ({ ...c }))
      : [],
    aiDetectedColors:
      Array.isArray(product.pendingColors) && product.pendingColors.length > 0
        ? product.pendingColors.map((c) => ({ ...c }))
        : null,
  };
}

function dedupeProductColors(list: ProductColor[]): ProductColor[] {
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
      });
    } else if (!existing.imageUrl && cleanImg) {
      byKey.set(key, {
        ...existing,
        imageUrl: cleanImg,
      });
    }
    if (byKey.size >= 20) break;
  }
  return Array.from(byKey.values());
}

export function AdminProductsTab({
  products,
  settings,
  onRefresh,
  onMessage,
  onToast,
}: AdminProductsTabProps) {
  const [search, setSearch] = useState('');
  const [draft, setDraft] = useState<EditorDraft | null>(null);
  const [savingMode, setSavingMode] = useState<ProductStatus | null>(null);
  const [uploadProgress, setUploadProgress] = useState<string | null>(null);
  const [synthesizing, setSynthesizing] = useState(false);
  const [detectingColors, setDetectingColors] = useState(false);
  const [searchingWebColors, setSearchingWebColors] = useState(false);
  const [cleaningKey, setCleaningKey] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  // Bulk product upload & staging queue state
  const [bulkPanelOpen, setBulkPanelOpen] = useState(false);
  const [bulkQueueCount, setBulkQueueCount] = useState(0);

  // Store-wide AI color scan & admin review state
  const [scanPanelOpen, setScanPanelOpen] = useState(false);
  const [scanningColors, setScanningColors] = useState(false);
  const [includeWebSearch, setIncludeWebSearch] = useState(true);
  const [scanProgress, setScanProgress] = useState<{ done: number; total: number } | null>(null);
  const [busyReviewId, setBusyReviewId] = useState<string | null>(null);
  const [approvingAll, setApprovingAll] = useState(false);
  const [reviewEdits, setReviewEdits] = useState<
    Record<string, { colors: ProductColor[]; images: ProductImageEntry[] }>
  >({});

  const scanAbortRef = useRef(false);
  const dataUrlCacheRef = useRef<Map<string, string>>(new Map());

  const notify = (msg: string, tone: AdminToastTone = 'info') => {
    onMessage(msg);
    onToast?.(msg, tone);
  };

  const pendingQueue = useMemo(
    () =>
      products.filter(
        (p) => Array.isArray(p.pendingColors) && p.pendingColors.length > 0
      ),
    [products]
  );

  const coloredCount = useMemo(
    () =>
      products.filter((p) => Array.isArray(p.colors) && p.colors.length > 0).length,
    [products]
  );

  useEffect(() => {
    setReviewEdits((prev) => {
      const next: Record<string, { colors: ProductColor[]; images: ProductImageEntry[] }> = {};
      for (const p of pendingQueue) {
        if (prev[p.id]) {
          next[p.id] = prev[p.id];
        } else {
          next[p.id] = {
            colors: (p.pendingColors || [])
              .filter((c) => c.name.trim().length > 0)
              .map((c) => ({ ...c })),
            images: [...(p.images || [])],
          };
        }
      }
      return next;
    });
  }, [pendingQueue]);

  const knownBrands = useMemo(() => {
    const map = new Map<string, string>();
    const addBrand = (b?: string) => {
      const clean = (b || '').trim();
      if (!clean) return;
      const key = clean.toLowerCase();
      if (!map.has(key)) map.set(key, clean);
    };
    (settings.knownBrands || []).forEach(addBrand);
    products.forEach((p) => addBrand(p.brand));
    return Array.from(map.values()).sort((a, b) => a.localeCompare(b));
  }, [settings.knownBrands, products]);

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return products;
    return products.filter((p) =>
      `${p.name} ${p.shortName || ''} ${p.brand || ''} ${p.cat} ${p.slug || ''}`
        .toLowerCase()
        .includes(q)
    );
  }, [products, search]);

  const openNewProduct = () => {
    setConfirmDelete(false);
    setDraft(buildNewDraft(settings));
  };

  const openEditProduct = (product: Product) => {
    setConfirmDelete(false);
    setDraft(buildEditDraft(product, settings));
  };

  const updateDraft = (patch: Partial<EditorDraft>) => {
    setDraft((prev) => (prev ? { ...prev, ...patch } : prev));
  };

  const handleNameChange = (value: string) => {
    setDraft((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        name: value,
        slug: prev.slugAuto ? slugifyProductName(value) : prev.slug,
      };
    });
  };

  const handleBaseChange = (value: string) => {
    setDraft((prev) => {
      if (!prev) return prev;
      const baseNum = Number(value);
      const markupNum = Number(prev.markup);
      const nextPrice =
        value.trim() !== '' && Number.isFinite(baseNum) && baseNum > 0
          ? String(calcSellingMajor(baseNum, markupNum))
          : prev.price;
      return { ...prev, base: value, price: nextPrice };
    });
  };

  const handleMarkupChange = (value: string) => {
    setDraft((prev) => {
      if (!prev) return prev;
      const baseNum = Number(prev.base);
      const markupNum = Number(value);
      const nextPrice =
        prev.base.trim() !== '' && Number.isFinite(baseNum) && baseNum > 0
          ? String(calcSellingMajor(baseNum, markupNum))
          : prev.price;
      return { ...prev, markup: value, price: nextPrice };
    });
  };

  const handleSizeTypeChange = (nextType: SizeType) => {
    setDraft((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        sizeType: nextType,
        sizesText: SIZE_TYPE_DEFAULTS[nextType].join(', '),
      };
    });
  };

  const handleUploadFiles = async (files: FileList | null) => {
    if (!draft || !files || files.length === 0) return;
    const remainingSlots = Math.max(0, 8 - draft.images.length);
    const batch = Array.from(files).slice(0, remainingSlots);
    if (batch.length === 0) {
      notify('Maximum of 8 photos per product.', 'err');
      return;
    }

    setUploadProgress(`Uploading 1/${batch.length}…`);
    try {
      const uploadedEntries: ProductImageEntry[] = [];
      for (let i = 0; i < batch.length; i++) {
        let previewDataUrl = '';
        setUploadProgress(`Uploading ${i + 1}/${batch.length}…`);
        const { url, publicId } = await uploadToCloudinary(batch[i], {
          folder: 'silvwears/products',
          onPreviewReady: (dataUrl) => {
            previewDataUrl = dataUrl;
          },
          onProgress: (pct) => {
            setUploadProgress(`Uploading ${i + 1}/${batch.length} (${pct}%)…`);
          },
        });
        if (previewDataUrl) {
          dataUrlCacheRef.current.set(url, previewDataUrl);
        }
        uploadedEntries.push({ url, publicId });
      }
      setDraft((prev) =>
        prev ? { ...prev, images: [...prev.images, ...uploadedEntries] } : prev
      );
      notify(
        `Photo added.`,
        'ok'
      );
    } catch (err) {
      notify(
        err instanceof Error ? err.message : 'Photo upload failed.',
        'err'
      );
    } finally {
      setUploadProgress(null);
    }
  };

  const removePhoto = (idx: number) => {
    setDraft((prev) => {
      if (!prev) return prev;
      const removedUrl = getImageUrl(prev.images[idx]);
      const nextImages = prev.images.filter((_, i) => i !== idx);
      return {
        ...prev,
        images: nextImages,
        colors: prev.colors.map((c) =>
          c.imageUrl === removedUrl ? { ...c, imageUrl: undefined } : c
        ),
        aiDetectedColors: prev.aiDetectedColors
          ? prev.aiDetectedColors.map((c) =>
              c.imageUrl === removedUrl ? { ...c, imageUrl: undefined } : c
            )
          : null,
      };
    });
  };

  const movePhoto = (idx: number, direction: -1 | 1) => {
    setDraft((prev) => {
      if (!prev) return prev;
      const target = idx + direction;
      if (target < 0 || target >= prev.images.length) return prev;
      const nextImages = [...prev.images];
      const [moved] = nextImages.splice(idx, 1);
      nextImages.splice(target, 0, moved);
      return { ...prev, images: nextImages };
    });
  };

  const buildHydratedImagePayload = async (entries: ProductImageEntry[]) => {
    const sliced = entries.slice(0, 8);
    const results = await Promise.all(
      sliced.map(async (entry) => {
        const url = getImageUrl(entry);
        if (!url) return null;
        let cached = dataUrlCacheRef.current.get(url);
        if (!cached) {
          const compressed = await compressImageUrlToDataUrl(url, 800, 0.78);
          if (compressed) {
            cached = compressed;
            dataUrlCacheRef.current.set(url, compressed);
          }
        }
        return cached ? { image: cached, imageUrl: url } : { imageUrl: url };
      })
    );
    return results.filter(
      (x): x is { image?: string; imageUrl: string } => x !== null
    );
  };

  const handleSynthesize = async () => {
    if (!draft) return;
    if (draft.images.length === 0) {
      notify('Upload a product image first, then tap AI Synthesize.', 'err');
      return;
    }

    setSynthesizing(true);
    try {
      const payloadImages = await buildHydratedImagePayload(draft.images);
      if (payloadImages.length === 0) {
        notify('Upload a product image first, then tap AI Synthesize.', 'err');
        return;
      }
      const currentCategories = settings.categories?.length
        ? settings.categories
        : DEFAULT_CATEGORIES;
      const result = await adminSynthesizeProduct({
        images: payloadImages,
        brands: knownBrands,
        categories: currentCategories,
        tone: settings.aiTone || DEFAULT_AI_TONE,
        currency: settings.currency,
      });

      const rawCat = sanitizeCategoryName(result.category || '');
      const existingMatch = rawCat
        ? currentCategories.find(
            (c) => c.toLowerCase() === rawCat.toLowerCase()
          )
        : undefined;

      let resolvedCat = existingMatch || draft.cat;
      let addedNewCat: string | null = null;

      if (rawCat && !existingMatch) {
        try {
          const added = await adminAddCategory(rawCat);
          resolvedCat = added.category;
          addedNewCat = added.category;
          await onRefresh();
        } catch {
          resolvedCat = rawCat;
        }
      }

      setDraft((prev) => {
        if (!prev) return prev;
        const nextName = result.name?.trim() || prev.name;
        const nextShort = result.short_name?.trim() || prev.shortName;
        const rawBrand = (result.brand || '').trim();
        const matchedBrand =
          knownBrands.find(
            (b) => b.toLowerCase() === rawBrand.toLowerCase()
          ) || rawBrand;
        const nextDesc = result.description?.trim() || prev.description;
        const nextSizeType: SizeType =
          result.size_type === 'clothing' ||
          result.size_type === 'shoes' ||
          result.size_type === 'none'
            ? result.size_type
            : prev.sizeType;
        const synthSizes =
          Array.isArray(result.sizes) && result.sizes.length > 0
            ? normalizeNigerianSizes(result.sizes, nextSizeType).sizes
            : SIZE_TYPE_DEFAULTS[nextSizeType];
        const nextSizes =
          nextSizeType === 'none'
            ? ''
            : synthSizes.length > 0
              ? synthSizes.join(', ')
              : SIZE_TYPE_DEFAULTS[nextSizeType].join(', ');

        const markupNum =
          Number(prev.markup) >= 0
            ? Number(prev.markup)
            : (settings.defaultMarkupPercent ?? 50);
        const hasBase =
          typeof result.base_price === 'number' &&
          Number.isFinite(result.base_price) &&
          result.base_price > 0;
        const nextBase = hasBase ? String(result.base_price) : prev.base;
        const nextPrice = hasBase
          ? String(calcSellingMajor(result.base_price, markupNum))
          : prev.price;

        const detectedColors = Array.isArray(result.colors)
          ? result.colors.map((c) => ({ ...c }))
          : [];

        return {
          ...prev,
          name: nextName,
          shortName: nextShort.slice(0, 40),
          brand: matchedBrand,
          cat: resolvedCat || prev.cat,
          description: nextDesc,
          base: nextBase,
          price: nextPrice,
          sizeType: nextSizeType,
          sizesText: nextSizes,
          slug: prev.slugAuto ? slugifyProductName(nextName) : prev.slug,
          aiDetectedColors:
            detectedColors.length > 0 ? detectedColors : prev.aiDetectedColors,
        };
      });

      if (addedNewCat) {
        notify(`Added new category "${addedNewCat}".`, 'ok');
      } else {
        notify(
          'Product details and colors detected. Review before saving.',
          'ok'
        );
      }
    } catch (err) {
      notify(
        err instanceof Error
          ? err.message
          : 'AI synthesis failed. You can still fill the form by hand.',
        'err'
      );
    } finally {
      setSynthesizing(false);
    }
  };

  const rehostExternalColorImages = async (
    colorsToFinalize: ProductColor[],
    currentImages: ProductImageEntry[],
    productName?: string
  ): Promise<{ colors: ProductColor[]; images: ProductImageEntry[] }> => {
    const nextImages = [...currentImages];
    const existingUrls = new Set(nextImages.map(getImageUrl).filter(Boolean));
    const canCloudinary = isCloudinaryConfigured();
    const uploadedCache = new Map<string, ProductImageEntry>();

    const finalizedColors: ProductColor[] = [];
    for (const c of colorsToFinalize) {
      const cleanName = c.name.trim().slice(0, 40);
      if (!cleanName) continue;
      let rawUrl = c.imageUrl?.trim() || '';

      if (rawUrl && rawUrl.startsWith('data:image/') && canCloudinary) {
        try {
          const hosted = await uploadRemoteDataUrlToCloudinary(
            rawUrl,
            `${productName || 'product'}-${cleanName}`
          );
          uploadedCache.set(rawUrl, hosted);
          rawUrl = hosted.url;
        } catch {
          // ignore if upload fails
        }
      } else if (
        rawUrl &&
        rawUrl.startsWith('https://') &&
        !rawUrl.startsWith('https://res.cloudinary.com/')
      ) {
        const cached = uploadedCache.get(rawUrl);
        if (cached) {
          rawUrl = getImageUrl(cached);
        } else if (canCloudinary) {
          try {
            const { dataUrl } = await adminFetchImageData(rawUrl);
            const hosted = await uploadRemoteDataUrlToCloudinary(
              dataUrl,
              `${productName || 'product'}-${cleanName}`
            );
            uploadedCache.set(rawUrl, hosted);
            rawUrl = hosted.url;
          } catch {
            // Keep verified external https:// URL if remote re-upload is blocked
          }
        }
      }

      if (rawUrl && !existingUrls.has(rawUrl) && nextImages.length < 8) {
        const cachedEntry = Array.from(uploadedCache.values()).find(
          (entry) => getImageUrl(entry) === rawUrl
        );
        nextImages.push(cachedEntry || rawUrl);
        existingUrls.add(rawUrl);
      }

      finalizedColors.push({
        name: cleanName,
        hex: normalizeHexColor(c.hex),
        ...(rawUrl ? { imageUrl: rawUrl } : {}),
      });
    }

    return {
      colors: dedupeProductColors(finalizedColors),
      images: nextImages,
    };
  };

  const handleDetectColors = async () => {
    if (!draft) return;
    if (draft.images.length === 0) {
      notify('Upload at least one photo first.', 'err');
      return;
    }

    setDetectingColors(true);
    try {
      const payloadImages = await buildHydratedImagePayload(draft.images);
      if (payloadImages.length === 0) {
        notify('Upload at least one photo first.', 'err');
        return;
      }
      const { colors } = await adminAnalyzeProductColors({
        images: payloadImages,
        name: draft.name,
        brand: draft.brand,
        cat: draft.cat,
        includeWebSearch: false,
      });
      if (!colors || colors.length === 0) {
        notify('No clear product colors were detected. Add colors manually below.', 'info');
        return;
      }
      setDraft((prev) => (prev ? { ...prev, aiDetectedColors: colors } : prev));
      notify(`Detected ${colors.length} color(s) for review.`, 'ok');
    } catch (err) {
      notify(
        err instanceof Error ? err.message : 'Color detection failed.',
        'err'
      );
    } finally {
      setDetectingColors(false);
    }
  };

  const handleFindWebColors = async () => {
    if (!draft) return;
    if (draft.images.length === 0 && !draft.name.trim()) {
      notify('Add a product name or upload at least one photo first.', 'err');
      return;
    }

    setSearchingWebColors(true);
    try {
      const payloadImages = await buildHydratedImagePayload(draft.images);
      const { colors } = await adminAnalyzeProductColors({
        images: payloadImages.length > 0 ? payloadImages : [{ imageUrl: '' }],
        name: draft.name,
        brand: draft.brand,
        cat: draft.cat,
        webOnly: true,
        existingColors: [
          ...draft.colors,
          ...(draft.aiDetectedColors || []),
        ].map((c) => ({ name: c.name, hex: c.hex })),
      });
      if (!colors || colors.length === 0) {
        notify(
          'No matching colorway photos were found online for this item.',
          'info'
        );
        return;
      }
      const currentAi = draft.aiDetectedColors || [];
      const seenNames = new Set(currentAi.map((m) => m.name.trim().toLowerCase()));
      const seenUrls = new Set(currentAi.map((m) => m.imageUrl?.trim()).filter(Boolean));
      const additions = colors.filter((c) => {
        const k = c.name.trim().toLowerCase();
        const url = c.imageUrl?.trim() || '';
        if (!seenNames.has(k)) {
          seenNames.add(k);
          if (url) seenUrls.add(url);
          return true;
        }
        if (url && !seenUrls.has(url)) {
          seenUrls.add(url);
          return true;
        }
        return false;
      });
      if (additions.length > 0) {
        setDraft((prev) =>
          prev
            ? {
                ...prev,
                aiDetectedColors: [...(prev.aiDetectedColors || []), ...additions],
              }
            : prev
        );
      }
      notify(
        additions.length > 0
          ? `Found ${additions.length} web colorway photo(s) for review.`
          : 'Matching web colorway photos are already in the review list.',
        additions.length > 0 ? 'ok' : 'info'
      );
    } catch (err) {
      notify(
        err instanceof Error ? err.message : 'Web color search failed.',
        'err'
      );
    } finally {
      setSearchingWebColors(false);
    }
  };

  const cleanColorPhotoWithAi = async (
    rawUrl: string,
    label: string
  ): Promise<string> => {
    const res = rawUrl.startsWith('data:image/')
      ? await adminRemoveWatermark({ image: rawUrl })
      : await adminRemoveWatermark({ imageUrl: rawUrl });

    if (isCloudinaryConfigured()) {
      try {
        const hosted = await uploadRemoteDataUrlToCloudinary(
          res.dataUrl,
          `${label}-cleaned`
        );
        return hosted.url;
      } catch {
        return res.dataUrl;
      }
    }
    return res.dataUrl;
  };

  const handleCleanDraftWatermark = async (idx: number) => {
    if (!draft?.aiDetectedColors?.[idx]?.imageUrl) return;
    const target = draft.aiDetectedColors[idx];
    const key = `draft-${idx}`;
    setCleaningKey(key);
    try {
      const cleanedUrl = await cleanColorPhotoWithAi(
        target.imageUrl!,
        `${draft.name || 'product'}-${target.name}`
      );
      setDraft((prev) => {
        if (!prev?.aiDetectedColors) return prev;
        const nextList = prev.aiDetectedColors.map((c, i) =>
          i === idx
            ? { ...c, imageUrl: cleanedUrl, watermarkStatus: 'cleaned' as const }
            : c
        );
        return { ...prev, aiDetectedColors: nextList };
      });
      notify(`Watermark cleaned for "${target.name}". Review and tap + Use.`, 'ok');
    } catch (err) {
      notify(
        err instanceof Error ? err.message : 'Could not clean watermark.',
        'err'
      );
    } finally {
      setCleaningKey(null);
    }
  };

  const handleCleanReviewWatermark = async (productId: string, colorIdx: number) => {
    const prod = products.find((p) => p.id === productId);
    const curr = reviewEdits[productId] || {
      colors: prod?.pendingColors || [],
      images: prod?.images || [],
    };
    const target = curr.colors[colorIdx];
    if (!target?.imageUrl) return;
    const key = `review-${productId}-${colorIdx}`;
    setCleaningKey(key);
    try {
      const cleanedUrl = await cleanColorPhotoWithAi(
        target.imageUrl,
        `${prod?.name || 'product'}-${target.name}`
      );
      updateReviewColors(productId, (latest) => ({
        ...latest,
        colors: latest.colors.map((c, i) =>
          i === colorIdx
            ? { ...c, imageUrl: cleanedUrl, watermarkStatus: 'cleaned' as const }
            : c
        ),
      }));
      notify(`Watermark cleaned for "${target.name}". Review and approve.`, 'ok');
    } catch (err) {
      notify(
        err instanceof Error ? err.message : 'Could not clean watermark.',
        'err'
      );
    } finally {
      setCleaningKey(null);
    }
  };

  const handleApplyDetectedToDraft = async (
    toApply: ProductColor[],
    remaining: ProductColor[] | null
  ) => {
    if (!draft || toApply.length === 0) return;
    setSearchingWebColors(true);
    try {
      const finalized = await rehostExternalColorImages(
        toApply,
        draft.images,
        draft.name
      );
      setDraft((prev) =>
        prev
          ? {
              ...prev,
              images: finalized.images,
              colors: dedupeProductColors([...prev.colors, ...finalized.colors]),
              aiDetectedColors:
                remaining && remaining.length > 0 ? remaining : null,
            }
          : prev
      );
      notify(`Added ${finalized.colors.length} color(s) & photo(s).`, 'ok');
    } catch {
      setDraft((prev) =>
        prev
          ? {
              ...prev,
              colors: dedupeProductColors([...prev.colors, ...toApply]),
              aiDetectedColors:
                remaining && remaining.length > 0 ? remaining : null,
            }
          : prev
      );
    } finally {
      setSearchingWebColors(false);
    }
  };

  const handleUploadColorPhoto = async (colorIdx: number, file: File | null) => {
    if (!draft || !file) return;
    if (draft.images.length >= 8) {
      notify('Maximum of 8 photos per product. Remove a photo first.', 'err');
      return;
    }
    setUploadProgress('Uploading color photo…');
    try {
      let previewDataUrl = '';
      const { url, publicId } = await uploadToCloudinary(file, {
        folder: 'silvwears/products',
        onPreviewReady: (dataUrl) => {
          previewDataUrl = dataUrl;
        },
        onProgress: (pct) => {
          setUploadProgress(`Uploading color photo (${pct}%)…`);
        },
      });
      if (previewDataUrl) {
        dataUrlCacheRef.current.set(url, previewDataUrl);
      }
      setDraft((prev) => {
        if (!prev) return prev;
        const nextColors = prev.colors.map((c, idx) =>
          idx === colorIdx ? { ...c, imageUrl: url } : c
        );
        return {
          ...prev,
          images: [...prev.images, { url, publicId }],
          colors: nextColors,
        };
      });
      notify('Color photo added and linked.', 'ok');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Upload failed.', 'err');
    } finally {
      setUploadProgress(null);
    }
  };

  const handleSave = async (targetStatus: ProductStatus) => {
    if (!draft) return;

    const cleanName = draft.name.trim();
    if (!cleanName) {
      notify('Add a product name first.', 'err');
      return;
    }

    const priceCents = majorToCents(Number(draft.price));
    const costCents =
      draft.base.trim() === '' ? null : majorToCents(Number(draft.base));
    const markupPercent =
      draft.markup.trim() === ''
        ? null
        : Math.max(0, Number(draft.markup) || 0);
    const stockQty =
      draft.stock.trim() === ''
        ? null
        : Math.max(0, Math.round(Number(draft.stock) || 0));

    if (targetStatus === 'published') {
      if (draft.images.length === 0) {
        notify('Add at least one photo before publishing.', 'err');
        return;
      }
      if (priceCents <= 0) {
        notify('Set a selling price before publishing.', 'err');
        return;
      }
    }

    const cleanSlug = slugifyProductName(draft.slug || cleanName);
    const parsedSizes =
      draft.sizeType === 'none'
        ? []
        : normalizeNigerianSizes(
            parseSizesInput(draft.sizesText),
            draft.sizeType
          ).sizes;
    const cleanColors = dedupeProductColors(draft.colors);

    const payload = {
      name: cleanName,
      shortName: draft.shortName.trim().slice(0, 60),
      brand: draft.brand.trim(),
      slug: cleanSlug || undefined,
      status: targetStatus,
      cat: draft.cat,
      priceCents,
      costCents,
      markupPercent,
      stockQty,
      outOfStock: draft.outOfStock,
      images: draft.images,
      description: draft.description.trim(),
      sizeType: draft.sizeType,
      sizes:
        draft.sizeType === 'none'
          ? null
          : parsedSizes.length > 0
            ? parsedSizes
            : null,
      colors: cleanColors.length > 0 ? cleanColors : null,
      pendingColors: null,
    };

    setSavingMode(targetStatus);
    try {
      let saved: Product;
      if (draft.id) {
        const res = await adminUpdateProduct(draft.id, payload);
        saved = res.product;
      } else {
        const res = await adminCreateProduct(payload);
        saved = res.product;
      }

      notify(
        targetStatus === 'published'
          ? `Product "${saved.name}" published.`
          : `Draft "${saved.name}" saved.`,
        'ok'
      );
      await onRefresh();
      setDraft(null);
    } catch (err) {
      notify(
        err instanceof Error ? err.message : 'Could not save product.',
        'err'
      );
    } finally {
      setSavingMode(null);
    }
  };

  const handleDelete = async () => {
    if (!draft?.id) return;
    if (!confirmDelete) {
      setConfirmDelete(true);
      return;
    }
    try {
      await adminDeleteProduct(draft.id);
      notify(`Product deleted.`, 'ok');
      setDraft(null);
      setConfirmDelete(false);
      await onRefresh();
    } catch (err) {
      notify(
        err instanceof Error ? err.message : 'Could not delete product.',
        'err'
      );
    }
  };

  const handleRunStoreColorScan = async (mode: 'missing' | 'all') => {
    const targets = products.filter((p) => {
      if (!Array.isArray(p.images) || p.images.length === 0) return false;
      if (mode === 'all') return true;
      const hasApproved = Array.isArray(p.colors) && p.colors.length > 0;
      const hasPending =
        Array.isArray(p.pendingColors) && p.pendingColors.length > 0;
      return !hasApproved && !hasPending;
    });

    if (targets.length === 0) {
      notify(
        mode === 'missing'
          ? 'All products with photos already have colors or are queued for review.'
          : 'No products have uploaded photos to scan.',
        'info'
      );
      return;
    }

    scanAbortRef.current = false;
    setScanPanelOpen(true);
    setScanningColors(true);
    setScanProgress({ done: 0, total: targets.length });

    let scanned = 0;
    let queued = 0;
    let skippedErrors = 0;
    let fatalErrorMsg: string | null = null;

    try {
      for (let i = 0; i < targets.length; i++) {
        if (scanAbortRef.current) break;
        const target = targets[i];
        try {
          const res = await adminScanStoreColors([target.id], {
            includeWebSearch,
          });
          for (const r of res.results || []) {
            if (r.pendingColors && r.pendingColors.length > 0) queued++;
            if (r.error) skippedErrors++;
          }
        } catch (err) {
          const status = (err as { status?: number })?.status;
          const msg = err instanceof Error ? err.message : 'Color scan error.';
          if (
            status === 401 ||
            status === 403 ||
            status === 429 ||
            msg.includes('GEMINI_API_KEY') ||
            msg.includes('API key')
          ) {
            fatalErrorMsg = msg;
            break;
          }
          skippedErrors++;
        }
        scanned++;
        setScanProgress({ done: scanned, total: targets.length });
      }
      await onRefresh();
      if (fatalErrorMsg) {
        notify(fatalErrorMsg, 'err');
      } else {
        notify(
          scanAbortRef.current
            ? `Scan stopped after ${scanned} product(s). ${queued} ready for review.`
            : `Scanned ${scanned} product(s). ${queued} ready for review${skippedErrors > 0 ? ` (${skippedErrors} skipped)` : ''}.`,
          queued > 0 || skippedErrors === 0 ? 'ok' : 'info'
        );
      }
    } catch (err) {
      await onRefresh().catch(() => {});
      notify(
        err instanceof Error ? err.message : 'Color scan stopped with an error.',
        'err'
      );
    } finally {
      setScanningColors(false);
      setScanProgress(null);
    }
  };

  const updateReviewColors = (
    productId: string,
    updater: (prev: { colors: ProductColor[]; images: ProductImageEntry[] }) => {
      colors: ProductColor[];
      images: ProductImageEntry[];
    }
  ) => {
    setReviewEdits((prev) => {
      const prod = products.find((p) => p.id === productId);
      const current = prev[productId] || {
        colors: (prod?.pendingColors || [])
          .filter((c) => c.name.trim().length > 0)
          .map((c) => ({ ...c })),
        images: [...(prod?.images || [])],
      };
      return { ...prev, [productId]: updater(current) };
    });
  };

  const handleUploadReviewColorPhoto = async (
    productId: string,
    colorIdx: number,
    file: File | null
  ) => {
    if (!file) return;
    const prod = products.find((p) => p.id === productId);
    const currentImages = reviewEdits[productId]?.images || prod?.images || [];
    if (currentImages.length >= 8) {
      notify('Maximum of 8 photos per product.', 'err');
      return;
    }
    setBusyReviewId(productId);
    try {
      const { url, publicId } = await uploadToCloudinary(file, {
        folder: 'silvwears/products',
      });
      updateReviewColors(productId, (curr) => ({
        images: [...curr.images, { url, publicId }],
        colors: curr.colors.map((c, idx) =>
          idx === colorIdx ? { ...c, imageUrl: url, source: 'uploaded' } : c
        ),
      }));
      notify('Color photo attached. Click Approve & save to publish.', 'ok');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Photo upload failed.', 'err');
    } finally {
      setBusyReviewId(null);
    }
  };

  const handleApproveReviewProduct = async (productId: string) => {
    const prod = products.find((p) => p.id === productId);
    const edit = reviewEdits[productId] || {
      colors: prod?.pendingColors || [],
      images: prod?.images || [],
    };
    setBusyReviewId(productId);
    try {
      const finalized = await rehostExternalColorImages(
        edit.colors,
        edit.images,
        prod?.name
      );
      await adminApproveProductColors([
        {
          productId,
          colors: finalized.colors,
          images: finalized.images,
        },
      ]);
      await onRefresh();
      notify(
        `Saved ${finalized.colors.length} color(s) for "${prod?.name || 'product'}".`,
        'ok'
      );
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not save colors.', 'err');
    } finally {
      setBusyReviewId(null);
    }
  };

  const handleDismissReviewProduct = async (productId: string) => {
    setBusyReviewId(productId);
    try {
      await adminDismissProductColors([productId]);
      await onRefresh();
      notify('Dismissed suggested colors.', 'info');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not dismiss suggestions.', 'err');
    } finally {
      setBusyReviewId(null);
    }
  };

  const handleApproveAllReviews = async () => {
    if (pendingQueue.length === 0) return;
    setApprovingAll(true);
    try {
      const payload = [];
      for (const p of pendingQueue) {
        const edit = reviewEdits[p.id] || {
          colors: p.pendingColors || [],
          images: p.images || [],
        };
        const finalized = await rehostExternalColorImages(
          edit.colors,
          edit.images,
          p.name
        );
        payload.push({
          productId: p.id,
          colors: finalized.colors,
          images: finalized.images,
        });
      }
      const res = await adminApproveProductColors(payload);
      await onRefresh();
      notify(`Approved and saved colors for ${res.updatedCount} product(s).`, 'ok');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Bulk approval failed.', 'err');
    } finally {
      setApprovingAll(false);
    }
  };

  // -------- PRODUCT EDITOR VIEW (exact admin__1__4d747823 layout) --------
  if (draft) {
    const uploading = uploadProgress !== null;
    const busy =
      savingMode !== null ||
      synthesizing ||
      detectingColors ||
      searchingWebColors ||
      cleaningKey !== null ||
      uploading;
    const wordCount = countWords(draft.description);
    const priceCents = majorToCents(Number(draft.price));
    const costCents =
      draft.base.trim() === '' ? null : majorToCents(Number(draft.base));
    const marginCents =
      costCents != null && priceCents > 0 ? priceCents - costCents : null;
    const lowThreshold = settings.lowStockThreshold ?? 3;
    const stockNum =
      draft.stock.trim() === ''
        ? null
        : Math.max(0, Math.round(Number(draft.stock) || 0));

    return (
      <div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setDraft(null)}
            className="sw-admx"
          >
            ← All products
          </button>

          <div className="flex items-center gap-2">
            <span
              className={`st-badge ${draft.status === 'draft' ? 'st-New' : 'st-Paid'}`}
            >
              {draft.status === 'draft' ? 'Draft' : 'Published'}
            </span>
            {draft.id && draft.status === 'published' && (
              <Link
                to={`/product/${encodeURIComponent(draft.slug || draft.id)}`}
                className="sw-admx"
              >
                <span>View page</span>
                <ExternalLink size={12} />
              </Link>
            )}
          </div>
        </div>

        <h3>{draft.id ? 'Edit product' : 'New product'}</h3>

        <div className="sw-arow">
          <b>Photos</b>
          <div className="sw-phrow">
            {draft.images.length === 0 ? (
              <span className="sw-nophoto">No photo</span>
            ) : (
              draft.images.map((entry, idx) => {
                const src = getImageUrl(entry);
                return (
                  <div key={`${src}-${idx}`} className="flex flex-col items-center gap-1">
                    <span className="sw-th">
                      <img src={src} alt="" referrerPolicy="no-referrer" />
                      <button
                        type="button"
                        onClick={() => removePhoto(idx)}
                        aria-label={`Remove photo ${idx + 1}`}
                        className="sw-th-rm"
                      >
                        <X size={12} />
                      </button>
                    </span>
                    {draft.images.length > 1 && (
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() => movePhoto(idx, -1)}
                          aria-label="Move photo left"
                          className="sw-admx px-1! py-0.5!"
                        >
                          <ChevronLeft size={11} />
                        </button>
                        <button
                          type="button"
                          disabled={idx === draft.images.length - 1}
                          onClick={() => movePhoto(idx, 1)}
                          aria-label="Move photo right"
                          className="sw-admx px-1! py-0.5!"
                        >
                          <ChevronRight size={11} />
                        </button>
                      </div>
                    )}
                  </div>
                );
              })
            )}

            {draft.images.length < 8 && (
              <label className="sw-admx">
                {uploading && <Loader2 size={13} className="animate-spin" />}
                <span>
                  {uploadProgress ||
                    (draft.images.length === 0
                      ? 'Upload main photo'
                      : 'Add photo')}
                </span>
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp,image/*"
                  multiple
                  hidden
                  disabled={uploading}
                  onChange={(e) => {
                    handleUploadFiles(e.target.files);
                    e.target.value = '';
                  }}
                />
              </label>
            )}
          </div>

          <div>
            <button
              type="button"
              disabled={draft.images.length === 0 || busy}
              onClick={handleSynthesize}
              className="sw-admp"
            >
              {synthesizing ? (
                <Loader2 size={13} className="animate-spin" />
              ) : (
                <Sparkles size={13} />
              )}
              <span>{synthesizing ? 'Analyzing…' : 'AI Synthesize'}</span>
            </button>
          </div>
          <div className="text-xs text-[var(--muted)]">
            AI analyzes all uploaded photos to fill the product details and
            detect every available color automatically.
          </div>
        </div>

        <div className="sw-arow">
          <label className="sw-f">
            Product name
            <input
              value={draft.name}
              onChange={(e) => handleNameChange(e.target.value)}
            />
          </label>

          <label className="sw-f">
            Short name, shown on product cards
            <input
              maxLength={40}
              value={draft.shortName}
              onChange={(e) => updateDraft({ shortName: e.target.value })}
            />
          </label>

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <label className="sw-f">
              Brand
              <input
                list="sw-brand-list"
                value={draft.brand}
                onChange={(e) => updateDraft({ brand: e.target.value })}
              />
            </label>

            <label className="sw-f">
              Category
              <select
                value={draft.cat}
                onChange={(e) =>
                  updateDraft({ cat: e.target.value as Category })
                }
              >
                {Array.from(
                  new Set(
                    [...(settings.categories || DEFAULT_CATEGORIES), draft.cat].filter(
                      Boolean
                    )
                  )
                ).map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <datalist id="sw-brand-list">
            {knownBrands.map((b) => (
              <option key={b} value={b} />
            ))}
          </datalist>

          <label className="sw-f">
            <span>
              Promo description · {wordCount} words · aim for 10 to 20
            </span>
            <textarea
              rows={4}
              value={draft.description}
              onChange={(e) => updateDraft({ description: e.target.value })}
            />
          </label>
        </div>

        <h3>Pricing</h3>
        <div className="sw-arow">
          <div className="grid grid-cols-3 gap-2">
            <label className="sw-f">
              Base price ({settings.currency})
              <input
                type="number"
                min="0"
                step="0.01"
                value={draft.base}
                onChange={(e) => handleBaseChange(e.target.value)}
              />
            </label>

            <label className="sw-f">
              Markup %
              <input
                type="number"
                min="0"
                step="1"
                value={draft.markup}
                onChange={(e) => handleMarkupChange(e.target.value)}
              />
            </label>

            <label className="sw-f">
              Selling price ({settings.currency})
              <input
                type="number"
                min="0"
                step="0.01"
                value={draft.price}
                onChange={(e) => updateDraft({ price: e.target.value })}
              />
            </label>
          </div>

          {marginCents !== null && (
            <div className="text-xs text-[var(--muted)]">
              Margin {formatMoney(marginCents, settings.currency)} per item
              {stockNum !== null && stockNum <= lowThreshold && (
                <>
                  {' · '}
                  <span className="font-bold text-[#D6453D]">low stock</span>
                </>
              )}
            </div>
          )}

          <label className="sw-f">
            Product URL
            <div className="sw-slug">
              <span>/product/</span>
              <input
                value={draft.slug}
                onChange={(e) =>
                  updateDraft({ slug: e.target.value, slugAuto: false })
                }
                onBlur={() =>
                  updateDraft({
                    slug: slugifyProductName(draft.slug || draft.name),
                  })
                }
              />
            </div>
          </label>
        </div>

        <h3>Sizes and stock</h3>
        <div className="sw-arow">
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <label className="sw-f">
              Size type
              <select
                value={draft.sizeType}
                onChange={(e) =>
                  handleSizeTypeChange(e.target.value as SizeType)
                }
              >
                <option value="clothing">clothing</option>
                <option value="shoes">shoes</option>
                <option value="none">none</option>
              </select>
            </label>

            <label className="sw-f">
              Stock, blank = not tracked
              <input
                type="number"
                min="0"
                value={draft.stock}
                onChange={(e) => updateDraft({ stock: e.target.value })}
              />
            </label>
          </div>

          <label className="sw-f">
            Sizes, separated by commas
            <input
              value={draft.sizesText}
              disabled={draft.sizeType === 'none'}
              placeholder={
                draft.sizeType === 'clothing'
                  ? 'M, L, XL, XXL, XXXL (XXXXL max)'
                  : draft.sizeType === 'shoes'
                    ? '38, 39, 40, 41, 42, 43, 44, 45, 46'
                    : ''
              }
              onChange={(e) => updateDraft({ sizesText: e.target.value })}
            />
          </label>

          {draft.sizeType === 'clothing' && (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] text-[var(--muted)]">
                Quick pick (M to XXXL, XXXXL max):
              </span>
              {CLOTHING_SIZE_OPTIONS.map((sz) => {
                const activeSizes = normalizeNigerianSizes(
                  parseSizesInput(draft.sizesText),
                  'clothing'
                ).sizes;
                const active = activeSizes.includes(sz);
                return (
                  <button
                    key={sz}
                    type="button"
                    aria-pressed={active}
                    onClick={() => {
                      const next = active
                        ? activeSizes.filter((s) => s !== sz)
                        : [...activeSizes, sz];
                      const ordered = CLOTHING_SIZE_OPTIONS.filter((opt) =>
                        next.includes(opt)
                      );
                      const customExtras = next.filter(
                        (s) =>
                          !(CLOTHING_SIZE_OPTIONS as readonly string[]).includes(s)
                      );
                      updateDraft({
                        sizesText: [...ordered, ...customExtras].join(', '),
                      });
                    }}
                    className={`cursor-pointer rounded-full border px-2.5 py-0.5 text-xs font-semibold transition ${
                      active
                        ? 'border-[var(--ink)] bg-[var(--ink)] text-[var(--bg)]'
                        : 'border-[var(--line)] bg-transparent text-[var(--muted)] hover:border-[var(--ink)] hover:text-[var(--ink)]'
                    }`}
                  >
                    {sz}
                  </button>
                );
              })}
            </div>
          )}

          <label className="flex cursor-pointer items-center justify-between gap-2 text-sm">
            <span>Show as sold out on the site</span>
            <input
              type="checkbox"
              checked={draft.outOfStock}
              onChange={(e) => updateDraft({ outOfStock: e.target.checked })}
              className="h-4 w-4 accent-[var(--accent)]"
            />
          </label>
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
          <h3 className="m-0!">Colors</h3>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={draft.images.length === 0 || busy}
              onClick={handleDetectColors}
              className="sw-admx"
            >
              {detectingColors ? (
                <Loader2 size={13} className="animate-spin" />
              ) : (
                <Sparkles size={13} />
              )}
              <span>{detectingColors ? 'Scanning photos…' : 'Detect colors'}</span>
            </button>

            <button
              type="button"
              disabled={(draft.images.length === 0 && !draft.name.trim()) || busy}
              onClick={handleFindWebColors}
              className="sw-admx"
            >
              {searchingWebColors ? (
                <Loader2 size={13} className="animate-spin" />
              ) : (
                <Globe size={13} />
              )}
              <span>{searchingWebColors ? 'Searching web…' : 'Find web photos'}</span>
            </button>

            <button
              type="button"
              disabled={busy}
              onClick={() =>
                updateDraft({
                  colors: [
                    ...draft.colors,
                    {
                      name: '',
                      hex: '#12151F',
                      ...(getImageUrl(draft.images[0])
                        ? { imageUrl: getImageUrl(draft.images[0]) }
                        : {}),
                    },
                  ],
                })
              }
              className="sw-admx"
            >
              <Plus size={13} />
              <span>Add color</span>
            </button>
          </div>
        </div>

        <div className="sw-arow">
          {draft.aiDetectedColors && draft.aiDetectedColors.length > 0 && (
            <div className="rounded-xl border border-[var(--accent)]/40 bg-[var(--accent)]/8 p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-bold text-[var(--ink)]">
                  AI found {draft.aiDetectedColors.length} colorway(s) for review
                </span>
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      handleApplyDetectedToDraft(draft.aiDetectedColors || [], null)
                    }
                    className="sw-admp px-2.5! py-1! text-xs!"
                  >
                    <Check size={12} />
                    <span>Apply all</span>
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => updateDraft({ aiDetectedColors: null })}
                    className="sw-admx px-2.5! py-1! text-xs!"
                  >
                    Dismiss
                  </button>
                </div>
              </div>

              <div className="mt-2.5 flex flex-wrap gap-2">
                {draft.aiDetectedColors.map((ac, aIdx) => {
                  const cleaningThis = cleaningKey === `draft-${aIdx}`;
                  const wmLabel =
                    ac.watermarkStatus === 'cleaned'
                      ? 'Web · Watermark cleaned'
                      : ac.watermarkStatus === 'minor'
                        ? 'Web · Light watermark'
                        : 'Web · Clean';
                  return (
                    <div
                      key={`${ac.name}-${aIdx}`}
                      className="flex max-w-full flex-wrap items-center gap-2 rounded-lg border border-[var(--line)] bg-[var(--surface)] px-2.5 py-1.5 text-xs"
                    >
                      <span
                        className="h-4 w-4 shrink-0 rounded-full border border-black/20"
                        style={{ backgroundColor: normalizeHexColor(ac.hex) }}
                      />
                      {ac.imageUrl && (
                        <img
                          src={ac.imageUrl}
                          alt={ac.name}
                          referrerPolicy="no-referrer"
                          className="h-10 w-10 shrink-0 rounded object-cover"
                        />
                      )}
                      <div className="min-w-0">
                        <div className="font-semibold">{ac.name}</div>
                        {ac.source === 'web' && (
                          <div
                            className={`text-[10px] font-medium ${
                              ac.watermarkStatus === 'minor'
                                ? 'text-[#B88B14]'
                                : ac.watermarkStatus === 'cleaned'
                                  ? 'text-[#2E9E6B]'
                                  : 'text-[var(--muted)]'
                            }`}
                          >
                            {wmLabel}
                          </div>
                        )}
                      </div>
                      {ac.imageUrl && ac.source === 'web' && ac.watermarkStatus !== 'cleaned' && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleCleanDraftWatermark(aIdx)}
                          className="inline-flex items-center gap-1 rounded border border-[var(--line)] bg-[var(--bg)] px-1.5 py-0.5 text-[11px] font-medium text-[var(--ink)] hover:border-[var(--accent)]"
                        >
                          {cleaningThis ? (
                            <Loader2 size={10} className="animate-spin" />
                          ) : (
                            <Wand2 size={10} />
                          )}
                          <span>{cleaningThis ? 'Cleaning…' : 'Remove watermark'}</span>
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          handleApplyDetectedToDraft(
                            [ac],
                            (draft.aiDetectedColors || []).filter(
                              (_, i) => i !== aIdx
                            )
                          )
                        }
                        className="font-semibold text-[var(--accent)] hover:underline"
                      >
                        + Use
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {draft.colors.length === 0 ? (
            <p className="m-0 text-xs text-[var(--muted)]">
              No colors set. Tap <b>Detect colors</b> to analyze all uploaded
              photos or click <b>Add color</b> to pick colors manually and link
              a photo to each color.
            </p>
          ) : (
            <div className="space-y-2.5">
              {draft.colors.map((c, cIdx) => {
                const draftImgUrls = draft.images.map(getImageUrl).filter(Boolean);
                return (
                  <div
                    key={cIdx}
                    className="rounded-xl border border-[var(--line)] bg-[var(--bg)] p-2.5"
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        type="color"
                        aria-label={`Color swatch ${cIdx + 1}`}
                        value={normalizeHexColor(c.hex)}
                        onChange={(e) => {
                          const next = [...draft.colors];
                          next[cIdx] = { ...next[cIdx], hex: e.target.value.toUpperCase() };
                          updateDraft({ colors: next });
                        }}
                        className="h-9 w-10 cursor-pointer rounded-lg border border-[var(--line)] bg-transparent p-0.5"
                      />
                      <input
                        type="text"
                        value={c.name}
                        maxLength={40}
                        placeholder="Color name (e.g. Navy Blue)"
                        onChange={(e) => {
                          const next = [...draft.colors];
                          next[cIdx] = { ...next[cIdx], name: e.target.value };
                          updateDraft({ colors: next });
                        }}
                        className="sw-si min-w-[140px] flex-1 bg-[var(--surface)]!"
                      />
                      {draft.images.length < 8 && (
                        <label className="sw-admx px-2.5! py-1.5! text-xs!">
                          <ImagePlus size={12} />
                          <span>Add photo</span>
                          <input
                            type="file"
                            accept="image/jpeg,image/png,image/webp,image/*"
                            hidden
                            disabled={uploading}
                            onChange={(e) => {
                              handleUploadColorPhoto(cIdx, e.target.files?.[0] || null);
                              e.target.value = '';
                            }}
                          />
                        </label>
                      )}
                      <button
                        type="button"
                        aria-label={`Remove color ${c.name || cIdx + 1}`}
                        onClick={() =>
                          updateDraft({
                            colors: draft.colors.filter((_, i) => i !== cIdx),
                          })
                        }
                        className="sw-admx px-2! py-1.5! text-[#D6453D]!"
                      >
                        <X size={13} />
                      </button>
                    </div>

                    {draftImgUrls.length > 0 && (
                      <div className="mt-2 flex flex-wrap items-center gap-1.5">
                        <span className="text-[11px] text-[var(--muted)]">
                          Photo:
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            const next = [...draft.colors];
                            next[cIdx] = { ...next[cIdx], imageUrl: undefined };
                            updateDraft({ colors: next });
                          }}
                          className={`rounded-md border px-2 py-0.5 text-[11px] ${
                            !c.imageUrl
                              ? 'border-[var(--accent)] font-bold text-[var(--accent)]'
                              : 'border-[var(--line)] text-[var(--muted)]'
                          }`}
                        >
                          None
                        </button>
                        {draftImgUrls.map((url, imgIdx) => {
                          const selected = c.imageUrl === url;
                          return (
                            <button
                              key={`${url}-${imgIdx}`}
                              type="button"
                              onClick={() => {
                                const next = [...draft.colors];
                                next[cIdx] = { ...next[cIdx], imageUrl: url };
                                updateDraft({ colors: next });
                              }}
                              aria-label={`Link photo ${imgIdx + 1} to ${c.name || 'color'}`}
                              aria-pressed={selected}
                              className={`h-8 w-8 overflow-hidden rounded-md border-2 p-0 transition ${
                                selected
                                  ? 'border-[var(--accent)] ring-1 ring-[var(--accent)]'
                                  : 'border-transparent opacity-65 hover:opacity-100'
                              }`}
                            >
                              <img
                                src={url}
                                alt=""
                                referrerPolicy="no-referrer"
                                className="h-full w-full object-cover"
                              />
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="mt-3.5 grid grid-cols-2 gap-2.5">
          <button
            type="button"
            disabled={busy}
            onClick={() => handleSave('draft')}
            className="sw-admx"
          >
            {savingMode === 'draft' ? 'Saving…' : 'Save as draft'}
          </button>

          <button
            type="button"
            disabled={busy}
            onClick={() => handleSave('published')}
            className="sw-admp"
          >
            {savingMode === 'published' ? 'Publishing…' : 'Publish'}
          </button>
        </div>

        {draft.id && (
          <div className="mt-2.5">
            <button
              type="button"
              disabled={busy}
              onClick={handleDelete}
              onBlur={() => setConfirmDelete(false)}
              className="sw-admx text-[#D6453D]!"
            >
              {confirmDelete ? 'Tap again to delete' : 'Delete product'}
            </button>
          </div>
        )}
      </div>
    );
  }

  // -------- PRODUCTS LIST VIEW (exact admin__1__4d747823 vList2) --------
  return (
    <div>
      <div className="flex flex-wrap items-center gap-2.5">
        <button type="button" onClick={openNewProduct} className="sw-admp">
          <Plus size={14} />
          <span>New product</span>
        </button>

        <button
          type="button"
          onClick={() => setBulkPanelOpen((prev) => !prev)}
          className="sw-admx whitespace-nowrap"
        >
          <Images size={14} />
          <span>Bulk Upload</span>
          {bulkQueueCount > 0 && (
            <span className="ml-1 inline-flex h-5 min-w-[20px] items-center justify-center rounded-full bg-[var(--accent)] px-1.5 text-[11px] font-bold text-[var(--aink)]">
              {bulkQueueCount}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => setScanPanelOpen((prev) => !prev)}
          className="sw-admx whitespace-nowrap"
        >
          <Palette size={14} />
          <span>AI Color Scan</span>
          {pendingQueue.length > 0 && (
            <span className="ml-1 inline-flex h-5 min-w-[20px] items-center justify-center rounded-full bg-[var(--accent)] px-1.5 text-[11px] font-bold text-[var(--aink)]">
              {pendingQueue.length}
            </span>
          )}
        </button>

        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search products"
          aria-label="Search products"
          className="sw-si min-w-[160px] flex-1"
        />
      </div>

      <AdminBulkUploadPanel
        open={bulkPanelOpen}
        onToggleOpen={setBulkPanelOpen}
        settings={settings}
        knownBrands={knownBrands}
        onRefresh={onRefresh}
        notify={notify}
        onQueueCountChange={setBulkQueueCount}
      />

      {(scanPanelOpen || pendingQueue.length > 0) && (
        <div className="sw-arow mt-3">
          <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
            <div className="min-w-0">
              <b className="block text-sm">Website Color Check &amp; Review</b>
              <div className="text-xs text-[var(--muted)]">
                {coloredCount}/{products.length} products have colors ·{' '}
                {pendingQueue.length} awaiting review
              </div>
            </div>

            <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
              {scanningColors ? (
                <button
                  type="button"
                  onClick={() => {
                    scanAbortRef.current = true;
                  }}
                  className="sw-admx text-[#D6453D]!"
                >
                  <Loader2 size={13} className="animate-spin" />
                  <span>
                    Scanning {scanProgress?.done ?? 0}/{scanProgress?.total ?? 0}{' '}
                    · Stop
                  </span>
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => handleRunStoreColorScan('missing')}
                    className="sw-admp"
                  >
                    <Sparkles size={13} />
                    <span>Scan missing colors</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleRunStoreColorScan('all')}
                    className="sw-admx"
                  >
                    <span>Scan all products</span>
                  </button>
                </>
              )}
              {pendingQueue.length > 0 && (
                <button
                  type="button"
                  disabled={approvingAll || scanningColors}
                  onClick={handleApproveAllReviews}
                  className="sw-admp"
                >
                  <Check size={13} />
                  <span>
                    {approvingAll
                      ? 'Saving…'
                      : `Approve all (${pendingQueue.length})`}
                  </span>
                </button>
              )}
            </div>
          </div>

          <label className="flex cursor-pointer items-center gap-2 text-xs text-[var(--muted)]">
            <input
              type="checkbox"
              checked={includeWebSearch}
              disabled={scanningColors}
              onChange={(e) => setIncludeWebSearch(e.target.checked)}
              className="h-4 w-4 shrink-0 accent-[var(--accent)]"
            />
            <span>
              Search web for extra colorways &amp; product photos
            </span>
          </label>

          {pendingQueue.length === 0 ? (
            <p className="m-0 text-xs text-[var(--muted)]">
              Run <b>Scan missing colors</b> to inspect product photos across the
              store with AI, search online for colorway photos, and stage them
              here for your approval.
            </p>
          ) : (
            <div className="mt-1 min-w-0 space-y-3">
              {pendingQueue.map((p) => {
                const edit = reviewEdits[p.id] || {
                  colors: (p.pendingColors || [])
                    .filter((c) => c.name.trim().length > 0)
                    .map((c) => ({ ...c })),
                  images: [...(p.images || [])],
                };
                const baseUrls = edit.images.map(getImageUrl).filter(Boolean);
                const extraColorUrls = edit.colors
                  .map((c) => c.imageUrl?.trim() || '')
                  .filter((u) => u && !baseUrls.includes(u));
                const allPreviewUrls = Array.from(
                  new Set([...baseUrls, ...extraColorUrls])
                );
                const isBusy = busyReviewId === p.id || approvingAll;

                return (
                  <div
                    key={p.id}
                    className="min-w-0 rounded-xl border border-[var(--line)] bg-[var(--bg)] p-2.5 sm:p-3"
                  >
                    <div className="flex min-w-0 flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                      <div className="flex min-w-0 items-center gap-2.5">
                        {baseUrls[0] && (
                          <img
                            src={baseUrls[0]}
                            alt=""
                            referrerPolicy="no-referrer"
                            className="h-10 w-10 shrink-0 rounded-lg object-cover"
                          />
                        )}
                        <div className="min-w-0 flex-1">
                          <b className="block truncate text-sm">{p.name}</b>
                          <span className="block truncate text-xs text-[var(--muted)]">
                            {p.cat} · {baseUrls.length} gallery photo(s)
                          </span>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() =>
                            updateReviewColors(p.id, (curr) => ({
                              ...curr,
                              colors: [
                                ...curr.colors,
                                { name: '', hex: '#12151F', imageUrl: baseUrls[0] },
                              ],
                            }))
                          }
                          className="sw-admx px-2.5! py-1! text-xs!"
                        >
                          <Plus size={12} />
                          <span>Color</span>
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleApproveReviewProduct(p.id)}
                          className="sw-admp px-3! py-1! text-xs!"
                        >
                          <Check size={12} />
                          <span>Approve &amp; save</span>
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleDismissReviewProduct(p.id)}
                          className="sw-admx px-2.5! py-1! text-xs!"
                        >
                          Dismiss
                        </button>
                      </div>
                    </div>

                    <div className="mt-2.5 min-w-0 space-y-2">
                      {edit.colors.map((c, cIdx) => {
                        const isWeb =
                          c.source === 'web' ||
                          (Boolean(c.imageUrl) && !baseUrls.includes(c.imageUrl || ''));
                        return (
                          <div
                            key={cIdx}
                            className="min-w-0 rounded-lg border border-[var(--line)] bg-[var(--surface)] p-2"
                          >
                            <div className="flex min-w-0 flex-wrap items-center gap-1.5 sm:gap-2">
                              <input
                                type="color"
                                aria-label={`${p.name} color ${cIdx + 1}`}
                                value={normalizeHexColor(c.hex)}
                                onChange={(e) =>
                                  updateReviewColors(p.id, (curr) => ({
                                    ...curr,
                                    colors: curr.colors.map((item, idx) =>
                                      idx === cIdx
                                        ? { ...item, hex: e.target.value.toUpperCase() }
                                        : item
                                    ),
                                  }))
                                }
                                className="h-8 w-9 shrink-0 cursor-pointer rounded border border-[var(--line)] bg-transparent p-0.5"
                              />
                              <input
                                type="text"
                                value={c.name}
                                maxLength={40}
                                placeholder="Color name"
                                onChange={(e) =>
                                  updateReviewColors(p.id, (curr) => ({
                                    ...curr,
                                    colors: curr.colors.map((item, idx) =>
                                      idx === cIdx ? { ...item, name: e.target.value } : item
                                    ),
                                  }))
                                }
                                className="sw-si min-w-0 flex-1 basis-[120px] py-1.5! text-xs!"
                              />
                              {edit.images.length < 8 && (
                                <label className="sw-admx shrink-0 whitespace-nowrap px-2! py-1! text-[11px]!">
                                  <ImagePlus size={12} />
                                  <span>Add photo</span>
                                  <input
                                    type="file"
                                    accept="image/jpeg,image/png,image/webp,image/*"
                                    hidden
                                    disabled={isBusy}
                                    onChange={(e) => {
                                      handleUploadReviewColorPhoto(
                                        p.id,
                                        cIdx,
                                        e.target.files?.[0] || null
                                      );
                                      e.target.value = '';
                                    }}
                                  />
                                </label>
                              )}
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() =>
                                  updateReviewColors(p.id, (curr) => ({
                                    ...curr,
                                    colors: curr.colors.filter((_, idx) => idx !== cIdx),
                                  }))
                                }
                                aria-label="Remove suggested color"
                                className="sw-admx shrink-0 px-1.5! py-1! text-[#D6453D]!"
                              >
                                <X size={12} />
                              </button>
                            </div>

                            {isWeb && c.imageUrl && (
                              <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[11px] text-[var(--muted)]">
                                <span
                                  className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 font-semibold ${
                                    c.watermarkStatus === 'minor'
                                      ? 'bg-[#E0B84A]/20 text-[#9A7409]'
                                      : c.watermarkStatus === 'cleaned'
                                        ? 'bg-[#2E9E6B]/15 text-[#2E9E6B]'
                                        : 'bg-[var(--accent)]/12 text-[var(--accent)]'
                                  }`}
                                >
                                  <Globe size={10} />
                                  <span>
                                    {c.watermarkStatus === 'cleaned'
                                      ? 'Web photo · Watermark cleaned'
                                      : c.watermarkStatus === 'minor'
                                        ? 'Web photo · Light watermark (review)'
                                        : 'Web photo · Clean'}
                                  </span>
                                </span>
                                {c.watermarkStatus !== 'cleaned' && (
                                  <button
                                    type="button"
                                    disabled={isBusy || cleaningKey !== null}
                                    onClick={() => handleCleanReviewWatermark(p.id, cIdx)}
                                    className="inline-flex items-center gap-1 rounded border border-[var(--line)] bg-[var(--bg)] px-1.5 py-0.5 text-[11px] font-medium text-[var(--ink)] hover:border-[var(--accent)]"
                                  >
                                    {cleaningKey === `review-${p.id}-${cIdx}` ? (
                                      <Loader2 size={10} className="animate-spin" />
                                    ) : (
                                      <Wand2 size={10} />
                                    )}
                                    <span>
                                      {cleaningKey === `review-${p.id}-${cIdx}`
                                        ? 'Cleaning…'
                                        : 'Remove watermark (AI)'}
                                    </span>
                                  </button>
                                )}
                                <span>Added to gallery on approve</span>
                              </div>
                            )}

                            {allPreviewUrls.length > 0 && (
                              <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                                <span className="text-[11px] text-[var(--muted)]">
                                  Linked photo:
                                </span>
                                {allPreviewUrls.map((url, imgIdx) => {
                                  const selected = c.imageUrl === url;
                                  return (
                                    <button
                                      key={`${url}-${imgIdx}`}
                                      type="button"
                                      onClick={() =>
                                        updateReviewColors(p.id, (curr) => ({
                                          ...curr,
                                          colors: curr.colors.map((item, idx) =>
                                            idx === cIdx
                                              ? {
                                                  ...item,
                                                  imageUrl: selected ? undefined : url,
                                                }
                                              : item
                                          ),
                                        }))
                                      }
                                      className={`h-8 w-8 shrink-0 overflow-hidden rounded border-2 p-0 transition ${
                                        selected
                                          ? 'border-[var(--accent)] opacity-100'
                                          : 'border-transparent opacity-60 hover:opacity-100'
                                      }`}
                                    >
                                      <img
                                        src={url}
                                        alt=""
                                        referrerPolicy="no-referrer"
                                        className="h-full w-full object-cover"
                                      />
                                    </button>
                                  );
                                })}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {filteredProducts.length === 0 ? (
        <p className="sw-admmsg px-0!">
          {products.length === 0
            ? 'No products yet. Tap New product and upload a photo to let AI fill in the details.'
            : 'No products match your search.'}
        </p>
      ) : (
        filteredProducts.map((p) => {
          const thumb = getImageUrl(p.images?.[0]);
          const isDraft = p.status === 'draft';
          const colors = Array.isArray(p.colors) ? p.colors : [];
          const hasPending =
            Array.isArray(p.pendingColors) && p.pendingColors.length > 0;
          return (
            <div key={p.id} className="sw-arow sw-prow">
              <div className="sw-pth">
                {thumb && (
                  <img
                    src={thumb}
                    alt=""
                    loading="lazy"
                    referrerPolicy="no-referrer"
                  />
                )}
              </div>

              <div className="min-w-0">
                <b className="block truncate">{p.name || 'Untitled'}</b>
                <div className="truncate text-xs text-[var(--muted)]">
                  {p.cat}
                  {p.brand ? ` · ${p.brand}` : ''}
                  {' · '}
                  {formatMoney(p.priceCents, settings.currency)}
                  {p.stockQty != null ? ` · ${p.stockQty} in stock` : ''}
                </div>
                {(colors.length > 0 || hasPending) && (
                  <div className="mt-1 flex flex-wrap items-center gap-1.5">
                    {colors.slice(0, 6).map((c) => (
                      <span
                        key={c.name}
                        title={c.name}
                        className="inline-block h-3 w-3 rounded-full border border-black/25"
                        style={{ backgroundColor: normalizeHexColor(c.hex) }}
                      />
                    ))}
                    {colors.length > 6 && (
                      <span className="text-[11px] text-[var(--muted)]">
                        +{colors.length - 6}
                      </span>
                    )}
                    {hasPending && (
                      <span className="rounded bg-[#E0B84A]/20 px-1.5 py-0.5 text-[10px] font-bold text-[#9A7409]">
                        Review colors
                      </span>
                    )}
                  </div>
                )}
              </div>

              <span className={`st-badge ${isDraft ? 'st-New' : 'st-Paid'}`}>
                {isDraft ? 'Draft' : 'Published'}
              </span>

              <button
                type="button"
                onClick={() => openEditProduct(p)}
                className="sw-admx"
              >
                Edit
              </button>
            </div>
          );
        })
      )}
    </div>
  );
}
