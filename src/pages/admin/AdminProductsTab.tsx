import {
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Loader2,
  Plus,
  Sparkles,
  X,
} from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  adminAddCategory,
  adminCreateProduct,
  adminDeleteProduct,
  adminSynthesizeProduct,
  adminUpdateProduct,
} from '../../lib/api';
import { uploadToCloudinary } from '../../lib/cloudinary';
import {
  DEFAULT_AI_TONE,
  DEFAULT_CATEGORIES,
  getProductSizes,
  SIZE_TYPE_DEFAULTS,
  slugifyProductName,
} from '../../shared/defaults';
import {
  centsToMajor,
  formatMoney,
  getImageUrl,
  majorToCents,
  sanitizeCategoryName,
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
      notify('Upload a product image first, then tap AI Synthesize.', 'err');
      return;
    }

    setSynthesizing(true);
    try {
      const currentCategories = settings.categories?.length
        ? settings.categories
        : DEFAULT_CATEGORIES;
      const cachedDataUrl = dataUrlCacheRef.current.get(mainPhotoUrl);
      const result = await adminSynthesizeProduct({
        image: cachedDataUrl,
        imageUrl: cachedDataUrl ? undefined : mainPhotoUrl,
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
          shortName: nextShort.slice(0, 40),
          brand: matchedBrand,
          cat: resolvedCat || prev.cat,
          description: nextDesc,
          base: nextBase,
          price: nextPrice,
          sizeType: nextSizeType,
          sizesText: nextSizes,
          slug: prev.slugAuto ? slugifyProductName(nextName) : prev.slug,
        };
      });

      if (addedNewCat) {
        notify(`Added new category "${addedNewCat}".`, 'ok');
      } else {
        notify('Product details synthesized. Review and edit before saving.', 'ok');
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
      draft.sizeType === 'none' ? [] : parseSizesInput(draft.sizesText);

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

  // -------- PRODUCT EDITOR VIEW (exact admin__1__4d747823 layout) --------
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
            The first photo is the cover. AI reads it to fill the form, and you
            can edit everything afterwards.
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
              onChange={(e) => updateDraft({ sizesText: e.target.value })}
            />
          </label>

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
      <div className="grid grid-cols-2 items-center gap-2.5">
        <button type="button" onClick={openNewProduct} className="sw-admp">
          <Plus size={14} />
          <span>New product</span>
        </button>

        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search products"
          aria-label="Search products"
          className="sw-si"
        />
      </div>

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
