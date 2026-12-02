import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  ImagePlus,
  Loader2,
  Plus,
  Save,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  adminCreateProduct,
  adminDeleteProduct,
  adminSynthesizeProduct,
  adminUpdateProduct,
} from '../../lib/api';
import { uploadToCloudinary } from '../../lib/cloudinary';
import {
  CATEGORIES,
  DEFAULT_AI_TONE,
  getProductSizes,
  SIZE_TYPE_DEFAULTS,
  slugifyProductName,
} from '../../shared/defaults';
import {
  centsToMajor,
  formatMoney,
  getImageUrl,
  majorToCents,
  type Category,
  type Product,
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
    brand: '',
    slug: '',
    slugAuto: true,
    status: 'draft',
    cat: 'Women',
    base: '',
    markup: String(defaultMarkup),
    price: '',
    stock: '',
    description: '',
    sizeType: 'clothing',
    sizesText: SIZE_TYPE_DEFAULTS.clothing.join(', '),
    outOfStock: false,
    images: [],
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
    (Array.isArray(product.sizes) && product.sizes.length === 0
      ? 'none'
      : product.cat === 'Accessories' && !product.sizes?.length
        ? 'none'
        : 'clothing');

  const resolvedSizes =
    inferredSizeType === 'none' ? [] : getProductSizes(product);

  return {
    id: product.id,
    name: product.name,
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
  };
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
  const [confirmDelete, setConfirmDelete] = useState(false);

  // Cache resized JPEG data URLs by uploaded URL so AI Synthesize works immediately without a re-fetch
  const dataUrlCacheRef = useRef<Map<string, string>>(new Map());

  const notify = (msg: string, tone: AdminToastTone = 'info') => {
    onMessage(msg);
    onToast?.(msg, tone);
  };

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
      `${p.name} ${p.brand || ''} ${p.cat} ${p.slug || ''}`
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
        `Uploaded ${uploadedEntries.length} photo${uploadedEntries.length === 1 ? '' : 's'}.`,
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
    setDraft((prev) =>
      prev ? { ...prev, images: prev.images.filter((_, i) => i !== idx) } : prev
    );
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

  const handleSynthesize = async () => {
    if (!draft) return;
    const mainPhotoUrl = getImageUrl(draft.images[0]);
    if (!mainPhotoUrl) {
      notify('Upload a main photo first.', 'err');
      return;
    }

    setSynthesizing(true);
    try {
      const cachedDataUrl = dataUrlCacheRef.current.get(mainPhotoUrl);
      const result = await adminSynthesizeProduct({
        image: cachedDataUrl,
        imageUrl: cachedDataUrl ? undefined : mainPhotoUrl,
        brands: knownBrands,
        categories: CATEGORIES,
        tone: settings.aiTone || DEFAULT_AI_TONE,
        currency: settings.currency,
      });

      setDraft((prev) => {
        if (!prev) return prev;
        const nextName = result.name?.trim() || prev.name;
        const rawBrand = (result.brand || '').trim();
        const matchedBrand =
          knownBrands.find(
            (b) => b.toLowerCase() === rawBrand.toLowerCase()
          ) || rawBrand;
        const nextCat = CATEGORIES.includes(result.category)
          ? result.category
          : prev.cat;
        const nextDesc = result.description?.trim() || prev.description;
        const nextSizeType: SizeType =
          result.size_type === 'clothing' ||
          result.size_type === 'shoes' ||
          result.size_type === 'none'
            ? result.size_type
            : prev.sizeType;
        const nextSizes =
          nextSizeType === 'none'
            ? ''
            : Array.isArray(result.sizes) && result.sizes.length > 0
              ? result.sizes.join(', ')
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

        return {
          ...prev,
          name: nextName,
          brand: matchedBrand,
          cat: nextCat,
          description: nextDesc,
          base: nextBase,
          price: nextPrice,
          sizeType: nextSizeType,
          sizesText: nextSizes,
          slug: prev.slugAuto ? slugifyProductName(nextName) : prev.slug,
        };
      });

      notify('Fields filled from photo. Review and publish when ready.', 'ok');
    } catch (err) {
      notify(
        err instanceof Error ? err.message : 'AI synthesis failed.',
        'err'
      );
    } finally {
      setSynthesizing(false);
    }
  };

  const handleSave = async (targetStatus: ProductStatus) => {
    if (!draft) return;

    const cleanName = draft.name.trim();
    if (!cleanName) {
      notify('Enter a product name first.', 'err');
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
        notify('Upload at least one photo before publishing.', 'err');
        return;
      }
      if (priceCents <= 0) {
        notify('Enter a selling price greater than zero before publishing.', 'err');
        return;
      }
    }

    const cleanSlug = slugifyProductName(draft.slug || cleanName);
    const parsedSizes =
      draft.sizeType === 'none' ? [] : parseSizesInput(draft.sizesText);

    const payload = {
      name: cleanName,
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
          ? `Published "${saved.name}".`
          : `Saved "${saved.name}" as draft.`,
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
      notify(`Deleted "${draft.name || 'product'}".`, 'ok');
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

  // -------- DEDICATED PRODUCT EDITOR VIEW --------
  if (draft) {
    const uploading = uploadProgress !== null;
    const busy = savingMode !== null || synthesizing || uploading;
    const wordCount = countWords(draft.description);
    const priceCents = majorToCents(Number(draft.price));
    const costCents =
      draft.base.trim() === '' ? null : majorToCents(Number(draft.base));
    const marginCents =
      costCents != null && priceCents > 0 ? priceCents - costCents : null;
    const lowThreshold = settings.lowStockThreshold ?? 3;
    const stockNum =
      draft.stock.trim() === '' ? null : Math.max(0, Math.round(Number(draft.stock) || 0));

    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => setDraft(null)}
              className="sw-btn-outline inline-flex items-center gap-1.5 text-xs"
            >
              <ArrowLeft size={14} />
              <span>All products</span>
            </button>
            <h2 className="font-display text-2xl font-extrabold">
              {draft.id ? 'Edit product' : 'New product'}
            </h2>
            <span
              className={`st-badge ${draft.status === 'draft' ? 'st-New' : 'st-Paid'}`}
            >
              {draft.status === 'draft' ? 'Draft' : 'Published'}
            </span>
          </div>

          {draft.id && draft.status === 'published' && (
            <Link
              to={`/product/${encodeURIComponent(draft.slug || draft.id)}`}
              className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--accent)] no-underline hover:underline"
            >
              <span>View page</span>
              <ExternalLink size={12} />
            </Link>
          )}
        </div>

        {/* Photos + AI Synthesize Card */}
        <section className="sw-card-surface space-y-3 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold">Photos ({draft.images.length}/8)</h3>
              <p className="text-xs text-[var(--muted)]">
                First photo is the main cover and the source image for AI Synthesize.
              </p>
            </div>

            <button
              type="button"
              disabled={draft.images.length === 0 || busy}
              onClick={handleSynthesize}
              className="sw-btn-primary inline-flex items-center gap-1.5 text-xs"
            >
              {synthesizing ? (
                <Loader2 size={14} className="animate-spin" />
              ) : (
                <Sparkles size={14} />
              )}
              <span>{synthesizing ? 'Analyzing…' : 'AI Synthesize'}</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {draft.images.length === 0 ? (
              <span className="flex h-20 w-20 items-center justify-center rounded-2xl border border-dashed border-[var(--line)] bg-[var(--bg)] text-center text-[11px] text-[var(--muted)]">
                No photo
              </span>
            ) : (
              draft.images.map((entry, idx) => {
                const src = getImageUrl(entry);
                return (
                  <div
                    key={`${src}-${idx}`}
                    className="relative flex flex-col items-center gap-1"
                  >
                    <div className="relative h-20 w-20">
                      <img
                        src={src}
                        alt=""
                        referrerPolicy="no-referrer"
                        className="h-20 w-20 rounded-2xl border border-[var(--line)] object-cover"
                      />
                    {idx === 0 && (
                      <span className="absolute bottom-1 left-1 rounded-full bg-[#12151F]/80 px-1.5 py-0.5 text-[9px] font-bold text-white">
                        Main
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={() => removePhoto(idx)}
                      aria-label="Remove photo"
                      className="absolute -top-1.5 -right-1.5 flex h-5 w-5 cursor-pointer items-center justify-center rounded-full border-0 bg-[#12151F] text-white"
                    >
                      <X size={12} />
                    </button>
                  </div>
                  {draft.images.length > 1 && (
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => movePhoto(idx, -1)}
                        aria-label="Move photo left"
                        className="flex h-5 w-5 cursor-pointer items-center justify-center rounded-full border border-[var(--line)] bg-[var(--bg)] text-[var(--ink)] disabled:opacity-30"
                      >
                        <ChevronLeft size={12} />
                      </button>
                      <button
                        type="button"
                        disabled={idx === draft.images.length - 1}
                        onClick={() => movePhoto(idx, 1)}
                        aria-label="Move photo right"
                        className="flex h-5 w-5 cursor-pointer items-center justify-center rounded-full border border-[var(--line)] bg-[var(--bg)] text-[var(--ink)] disabled:opacity-30"
                      >
                        <ChevronRight size={12} />
                      </button>
                    </div>
                  )}
                </div>
                );
              })
            )}

            {draft.images.length < 8 && (
              <label className="sw-btn-outline inline-flex cursor-pointer items-center gap-1.5 text-xs">
                {uploading ? (
                  <Loader2 size={14} className="animate-spin" />
                ) : (
                  <ImagePlus size={14} />
                )}
                <span>
                  {uploadProgress ||
                    (draft.images.length === 0
                      ? 'Upload main photo'
                      : 'Add photo(s)')}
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
        </section>

        {/* Details Card */}
        <section className="sw-card-surface space-y-3 p-4">
          <h3 className="text-sm font-bold">Product details</h3>

          <label className="block text-[13px] text-[var(--muted)]">
            Product name
            <input
              value={draft.name}
              onChange={(e) => handleNameChange(e.target.value)}
              placeholder="e.g. Wrap midi dress"
              className="sw-admin-input mt-1"
            />
          </label>

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <label className="block text-[13px] text-[var(--muted)]">
              Brand (optional)
              <input
                list="sw-brand-list"
                value={draft.brand}
                onChange={(e) => updateDraft({ brand: e.target.value })}
                placeholder="e.g. Zara, Nike, Silv"
                className="sw-admin-input mt-1"
              />
              <datalist id="sw-brand-list">
                {knownBrands.map((b) => (
                  <option key={b} value={b} />
                ))}
              </datalist>
            </label>

            <label className="block text-[13px] text-[var(--muted)]">
              Category
              <select
                value={draft.cat}
                onChange={(e) =>
                  updateDraft({ cat: e.target.value as Category })
                }
                className="sw-admin-input mt-1"
              >
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <label className="block text-[13px] text-[var(--muted)]">
            <div className="flex items-center justify-between gap-2">
              <span>Description</span>
              <span className="text-[11px] font-medium text-[var(--muted)]">
                {wordCount} {wordCount === 1 ? 'word' : 'words'}
              </span>
            </div>
            <textarea
              rows={6}
              value={draft.description}
              onChange={(e) => updateDraft({ description: e.target.value })}
              placeholder="Fabric, fit, styling notes, and care instructions…"
              className="mt-1 w-full rounded-[20px] border-[1.5px] border-[var(--line)] bg-[var(--bg)] px-3.5 py-2.5 text-[15px] text-[var(--ink)]"
            />
          </label>
        </section>

        {/* Pricing & URL Card */}
        <section className="sw-card-surface space-y-3 p-4">
          <h3 className="text-sm font-bold">Pricing &amp; product URL</h3>

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
            <label className="block text-[13px] text-[var(--muted)]">
              Base price ({settings.currency})
              <input
                type="number"
                min="0"
                step="0.01"
                value={draft.base}
                onChange={(e) => handleBaseChange(e.target.value)}
                placeholder="0"
                className="sw-admin-input mt-1"
              />
            </label>

            <label className="block text-[13px] text-[var(--muted)]">
              Markup (%)
              <input
                type="number"
                min="0"
                step="1"
                value={draft.markup}
                onChange={(e) => handleMarkupChange(e.target.value)}
                className="sw-admin-input mt-1"
              />
            </label>

            <label className="block text-[13px] text-[var(--muted)]">
              Selling price ({settings.currency})
              <input
                type="number"
                min="0"
                step="0.01"
                value={draft.price}
                onChange={(e) => updateDraft({ price: e.target.value })}
                placeholder="0"
                className="sw-admin-input mt-1 font-bold"
              />
            </label>
          </div>

          {marginCents !== null && (
            <div className="text-xs text-[var(--muted)]">
              Margin {formatMoney(marginCents, settings.currency)} per item
              {stockNum !== null && stockNum <= lowThreshold && (
                <>
                  {' · '}
                  <span className="font-bold text-[#D6453D]">Low stock</span>
                </>
              )}
            </div>
          )}

          <label className="block text-[13px] text-[var(--muted)]">
            Product URL
            <div className="mt-1 flex items-center overflow-hidden rounded-full border-[1.5px] border-[var(--line)] bg-[var(--bg)]">
              <span className="select-none pl-3.5 pr-1 font-mono text-xs text-[var(--muted)]">
                /product/
              </span>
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
                placeholder="wrap-midi-dress"
                className="w-full border-0 bg-transparent py-2.5 pr-3.5 pl-0 font-mono text-sm text-[var(--ink)] outline-none"
              />
            </div>
          </label>
        </section>

        {/* Sizes & Stock Card */}
        <section className="sw-card-surface space-y-3 p-4">
          <h3 className="text-sm font-bold">Sizes &amp; stock</h3>

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <label className="block text-[13px] text-[var(--muted)]">
              Size type
              <select
                value={draft.sizeType}
                onChange={(e) =>
                  handleSizeTypeChange(e.target.value as SizeType)
                }
                className="sw-admin-input mt-1"
              >
                <option value="clothing">Clothing (XS–XL)</option>
                <option value="shoes">Shoes (EU 36–45)</option>
                <option value="none">One size / none</option>
              </select>
            </label>

            <label className="block text-[13px] text-[var(--muted)]">
              Stock (blank = untracked)
              <input
                type="number"
                min="0"
                value={draft.stock}
                onChange={(e) => updateDraft({ stock: e.target.value })}
                placeholder="Untracked"
                className="sw-admin-input mt-1"
              />
            </label>
          </div>

          <label className="block text-[13px] text-[var(--muted)]">
            Sizes (comma-separated)
            <input
              value={draft.sizesText}
              disabled={draft.sizeType === 'none'}
              onChange={(e) => updateDraft({ sizesText: e.target.value })}
              placeholder={
                draft.sizeType === 'none'
                  ? 'No sizes (one size)'
                  : SIZE_TYPE_DEFAULTS[draft.sizeType].join(', ')
              }
              className="sw-admin-input mt-1 disabled:opacity-50"
            />
          </label>

          <label className="flex cursor-pointer items-center justify-between gap-2 pt-1 text-sm">
            <span>Show as sold out on the storefront</span>
            <input
              type="checkbox"
              checked={draft.outOfStock}
              onChange={(e) => updateDraft({ outOfStock: e.target.checked })}
              className="h-4 w-4 accent-[var(--accent)]"
            />
          </label>
        </section>

        {/* Action Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 pt-1">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => handleSave('draft')}
              className="sw-btn-outline inline-flex items-center gap-1.5 text-sm"
            >
              {savingMode === 'draft' ? (
                <Loader2 size={15} className="animate-spin" />
              ) : (
                <Save size={15} />
              )}
              <span>
                {savingMode === 'draft' ? 'Saving…' : 'Save as draft'}
              </span>
            </button>

            <button
              type="button"
              disabled={busy}
              onClick={() => handleSave('published')}
              className="sw-btn-primary inline-flex items-center gap-1.5 text-sm"
            >
              {savingMode === 'published' ? (
                <Loader2 size={15} className="animate-spin" />
              ) : (
                <Save size={15} />
              )}
              <span>
                {savingMode === 'published' ? 'Publishing…' : 'Publish'}
              </span>
            </button>
          </div>

          {draft.id && (
            <button
              type="button"
              disabled={busy}
              onClick={handleDelete}
              onBlur={() => setConfirmDelete(false)}
              className="sw-btn-outline inline-flex items-center gap-1.5 text-xs text-[#D6453D]"
            >
              <Trash2 size={14} />
              <span>
                {confirmDelete ? 'Tap again to delete' : 'Delete product'}
              </span>
            </button>
          )}
        </div>
      </div>
    );
  }

  // -------- PRODUCTS LIST VIEW --------
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2.5">
        <button
          type="button"
          onClick={openNewProduct}
          className="sw-btn-primary inline-flex shrink-0 items-center gap-1.5"
        >
          <Plus size={16} />
          <span>New product</span>
        </button>

        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search products by name, brand, or category"
          aria-label="Search products"
          className="sw-admin-input min-w-[200px] flex-1"
        />
      </div>

      {filteredProducts.length === 0 ? (
        <div className="sw-card-surface p-6 text-center text-sm text-[var(--muted)]">
          {products.length === 0
            ? 'No products yet. Tap "New product" to add your first item.'
            : 'No products match your search.'}
        </div>
      ) : (
        <div className="space-y-2">
          {filteredProducts.map((p) => {
            const thumb = getImageUrl(p.images?.[0]);
            const isDraft = p.status === 'draft';
            return (
              <div
                key={p.id}
                className="sw-card-surface flex items-center gap-3 p-3"
              >
                {thumb ? (
                  <img
                    src={thumb}
                    alt=""
                    loading="lazy"
                    referrerPolicy="no-referrer"
                    className="h-12 w-12 shrink-0 rounded-2xl border border-[var(--line)] object-cover"
                  />
                ) : (
                  <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-[var(--line)] bg-[var(--bg)] text-[10px] text-[var(--muted)]">
                    No img
                  </div>
                )}

                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <b className="truncate text-sm">{p.name}</b>
                    <span
                      className={`st-badge ${isDraft ? 'st-New' : 'st-Paid'}`}
                    >
                      {isDraft ? 'Draft' : 'Published'}
                    </span>
                    {p.outOfStock && (
                      <span className="st-badge st-Cancelled">Sold out</span>
                    )}
                  </div>
                  <div className="mt-0.5 truncate text-xs text-[var(--muted)]">
                    {p.cat}
                    {p.brand ? ` · ${p.brand}` : ''}
                    {' · '}
                    {formatMoney(p.priceCents, settings.currency)}
                    {' · '}
                    {p.stockQty == null
                      ? 'Untracked'
                      : `${p.stockQty} in stock`}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => openEditProduct(p)}
                  className="sw-btn-outline shrink-0 px-3.5 py-1.5 text-xs"
                >
                  Edit
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
