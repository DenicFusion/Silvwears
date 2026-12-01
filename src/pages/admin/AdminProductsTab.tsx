import {
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  ImagePlus,
  Loader2,
  Plus,
  Save,
  Trash2,
  X,
} from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  adminCreateProduct,
  adminDeleteProduct,
  adminUpdateProduct,
  adminUploadImage,
} from '../../lib/api';
import { CATEGORIES, DEFAULT_CATEGORY_SIZES } from '../../shared/defaults';
import {
  centsToMajor,
  formatMoney,
  majorToCents,
  type Category,
  type Product,
  type StorePublicSettings,
} from '../../shared/types';

interface AdminProductsTabProps {
  products: Product[];
  settings: StorePublicSettings;
  onRefresh: () => Promise<void>;
  onMessage: (msg: string) => void;
}

interface ProductEditorCardProps {
  product: Product;
  settings: StorePublicSettings;
  onRefresh: () => Promise<void>;
  onMessage: (msg: string) => void;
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

function ProductEditorCard({
  product,
  settings,
  onRefresh,
  onMessage,
}: ProductEditorCardProps) {
  const [name, setName] = useState(product.name);
  const [cat, setCat] = useState<Category>(product.cat);
  const [price, setPrice] = useState(String(centsToMajor(product.priceCents)));
  const [cost, setCost] = useState(
    product.costCents != null ? String(centsToMajor(product.costCents)) : ''
  );
  const [stock, setStock] = useState(
    product.stockQty != null ? String(product.stockQty) : ''
  );
  const [description, setDescription] = useState(product.description || '');
  const [sizesText, setSizesText] = useState(
    Array.isArray(product.sizes) && product.sizes.length > 0
      ? product.sizes.join(', ')
      : ''
  );
  const [outOfStock, setOutOfStock] = useState(Boolean(product.outOfStock));
  const [images, setImages] = useState<string[]>(product.images || []);
  const [saving, setSaving] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const priceCents = majorToCents(Number(price));
  const costCents = cost.trim() === '' ? null : majorToCents(Number(cost));
  const stockQty =
    stock.trim() === '' ? null : Math.max(0, Math.round(Number(stock) || 0));
  const marginCents = costCents != null ? priceCents - costCents : null;
  const lowThreshold = settings.lowStockThreshold ?? 3;
  const categoryDefaults = DEFAULT_CATEGORY_SIZES[cat] ?? [];

  const handleSave = async () => {
    setSaving(true);
    try {
      const parsedSizes = parseSizesInput(sizesText);
      await adminUpdateProduct(product.id, {
        name: name.trim() || product.name,
        cat,
        priceCents,
        costCents,
        stockQty,
        outOfStock,
        images,
        description: description.trim(),
        sizes: parsedSizes.length > 0 ? parsedSizes : null,
      });
      onMessage(`Saved "${name.trim() || product.name}".`);
      await onRefresh();
    } catch (err) {
      onMessage(err instanceof Error ? err.message : 'Could not save product.');
    } finally {
      setSaving(false);
    }
  };

  const handleUploadFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const remainingSlots = Math.max(0, 8 - images.length);
    const batch = Array.from(files).slice(0, remainingSlots);
    if (batch.length === 0) {
      onMessage('Maximum of 8 photos per product.');
      return;
    }

    setUploadProgress(`Uploading 1/${batch.length}…`);
    try {
      const nextImages = [...images];
      for (let i = 0; i < batch.length; i++) {
        setUploadProgress(`Uploading ${i + 1}/${batch.length}…`);
        const url = await adminUploadImage(batch[i], 'products');
        nextImages.push(url);
      }
      setImages(nextImages);
      await adminUpdateProduct(product.id, { images: nextImages });
      onMessage(`Uploaded ${batch.length} photo${batch.length === 1 ? '' : 's'} for "${name}".`);
      await onRefresh();
    } catch (err) {
      onMessage(err instanceof Error ? err.message : 'Photo upload failed.');
    } finally {
      setUploadProgress(null);
    }
  };

  const removePhoto = async (idx: number) => {
    const nextImages = images.filter((_, i) => i !== idx);
    setImages(nextImages);
    try {
      await adminUpdateProduct(product.id, { images: nextImages });
      onMessage(`Removed photo from "${name}".`);
      await onRefresh();
    } catch (err) {
      onMessage(err instanceof Error ? err.message : 'Could not remove photo.');
    }
  };

  const movePhoto = async (idx: number, direction: -1 | 1) => {
    const target = idx + direction;
    if (target < 0 || target >= images.length) return;
    const nextImages = [...images];
    const [moved] = nextImages.splice(idx, 1);
    nextImages.splice(target, 0, moved);
    setImages(nextImages);
    try {
      await adminUpdateProduct(product.id, { images: nextImages });
      onMessage(`Reordered photos for "${name}".`);
      await onRefresh();
    } catch (err) {
      onMessage(err instanceof Error ? err.message : 'Could not reorder photos.');
    }
  };

  const handleDelete = async () => {
    if (!confirmDelete) {
      setConfirmDelete(true);
      return;
    }
    try {
      await adminDeleteProduct(product.id);
      onMessage(`Deleted "${product.name}".`);
      await onRefresh();
    } catch (err) {
      onMessage(err instanceof Error ? err.message : 'Could not delete product.');
    }
  };

  const uploading = uploadProgress !== null;

  return (
    <div className="sw-card-surface space-y-3 p-4">
      <div className="flex items-center justify-between gap-2">
        <span className="font-mono text-[11px] text-[var(--muted)]">
          ID: {product.id}
        </span>
        <Link
          to={`/product/${encodeURIComponent(product.id)}`}
          className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--accent)] no-underline hover:underline"
        >
          <span>View page</span>
          <ExternalLink size={12} />
        </Link>
      </div>

      <label className="block text-[13px] text-[var(--muted)]">
        Product name
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          className="sw-admin-input mt-1"
        />
      </label>

      <div className="grid grid-cols-2 gap-2.5">
        <label className="block text-[13px] text-[var(--muted)]">
          Category
          <select
            value={cat}
            onChange={(e) => setCat(e.target.value as Category)}
            className="sw-admin-input mt-1"
          >
            {CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </label>

        <label className="block text-[13px] text-[var(--muted)]">
          Price ({settings.currency})
          <input
            type="number"
            min="0"
            step="0.01"
            value={price}
            onChange={(e) => setPrice(e.target.value)}
            className="sw-admin-input mt-1"
          />
        </label>
      </div>

      <div className="grid grid-cols-2 gap-2.5">
        <label className="block text-[13px] text-[var(--muted)]">
          Stock (blank = untracked)
          <input
            type="number"
            min="0"
            value={stock}
            onChange={(e) => setStock(e.target.value)}
            className="sw-admin-input mt-1"
          />
        </label>

        <label className="block text-[13px] text-[var(--muted)]">
          Cost price ({settings.currency})
          <input
            type="number"
            min="0"
            step="0.01"
            value={cost}
            onChange={(e) => setCost(e.target.value)}
            className="sw-admin-input mt-1"
          />
        </label>
      </div>

      <label className="block text-[13px] text-[var(--muted)]">
        <div className="flex items-center justify-between gap-2">
          <span>Sizes (comma-separated, optional)</span>
          {sizesText.trim() !== '' && (
            <button
              type="button"
              onClick={() => setSizesText('')}
              className="cursor-pointer border-0 bg-transparent p-0 text-[11px] font-semibold text-[var(--accent)] hover:underline"
            >
              Use category defaults
            </button>
          )}
        </div>
        <input
          value={sizesText}
          onChange={(e) => setSizesText(e.target.value)}
          placeholder={
            categoryDefaults.length > 0
              ? `Default: ${categoryDefaults.join(', ')}`
              : 'Default: One size (leave blank)'
          }
          className="sw-admin-input mt-1"
        />
        <span className="mt-1 block text-[11px] text-[var(--muted)]">
          Leave blank to use {cat} defaults (
          {categoryDefaults.length > 0 ? categoryDefaults.join(', ') : 'One size'}
          ).
        </span>
      </label>

      <label className="block text-[13px] text-[var(--muted)]">
        Description (optional)
        <textarea
          rows={3}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="Fabric, fit, care notes, or available colors"
          className="mt-1 w-full rounded-[20px] border-[1.5px] border-[var(--line)] bg-[var(--bg)] px-3.5 py-2.5 text-[15px] text-[var(--ink)]"
        />
      </label>

      {marginCents !== null && (
        <div className="text-xs text-[var(--muted)]">
          Margin {formatMoney(marginCents, settings.currency)} per item
          {stockQty !== null && stockQty <= lowThreshold && (
            <>
              {' · '}
              <span className="font-bold text-[#D6453D]">Low stock</span>
            </>
          )}
        </div>
      )}

      <label className="flex cursor-pointer items-center justify-between gap-2 text-sm">
        <span>Show as sold out on the storefront</span>
        <input
          type="checkbox"
          checked={outOfStock}
          onChange={(e) => setOutOfStock(e.target.checked)}
          className="h-4 w-4 accent-[var(--accent)]"
        />
      </label>

      {/* Multiple Photos (resized to 1400px JPEG before upload) */}
      <div className="space-y-2">
        <div className="flex items-center justify-between text-[12px] text-[var(--muted)]">
          <span>Photos ({images.length}/8) — first photo is the main cover</span>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          {images.length === 0 ? (
            <span className="flex h-20 w-20 items-center justify-center rounded-2xl bg-[var(--bg)] text-center text-[11px] text-[var(--muted)]">
              No photo
            </span>
          ) : (
            images.map((src, idx) => (
              <div key={`${src}-${idx}`} className="relative flex flex-col items-center gap-1">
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
                {images.length > 1 && (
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
                      disabled={idx === images.length - 1}
                      onClick={() => movePhoto(idx, 1)}
                      aria-label="Move photo right"
                      className="flex h-5 w-5 cursor-pointer items-center justify-center rounded-full border border-[var(--line)] bg-[var(--bg)] text-[var(--ink)] disabled:opacity-30"
                    >
                      <ChevronRight size={12} />
                    </button>
                  </div>
                )}
              </div>
            ))
          )}

          {images.length < 8 && (
            <label className="sw-btn-outline inline-flex cursor-pointer items-center gap-1.5 text-xs">
              {uploading ? (
                <Loader2 size={14} className="animate-spin" />
              ) : (
                <ImagePlus size={14} />
              )}
              <span>{uploadProgress || 'Add photo(s)'}</span>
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
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
        <button
          type="button"
          disabled={saving}
          onClick={handleSave}
          className="sw-btn-primary inline-flex items-center gap-1.5 text-xs"
        >
          {saving ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
          <span>{saving ? 'Saving…' : 'Save changes'}</span>
        </button>

        <button
          type="button"
          onClick={handleDelete}
          onBlur={() => setConfirmDelete(false)}
          className="sw-btn-outline inline-flex items-center gap-1.5 text-xs"
        >
          <Trash2 size={14} />
          <span>{confirmDelete ? 'Tap again to delete' : 'Delete product'}</span>
        </button>
      </div>
    </div>
  );
}

export function AdminProductsTab({
  products,
  settings,
  onRefresh,
  onMessage,
}: AdminProductsTabProps) {
  const [adding, setAdding] = useState(false);

  const handleAddProduct = async () => {
    setAdding(true);
    try {
      await adminCreateProduct({
        name: 'New item',
        cat: 'Women',
        priceCents: 0,
        costCents: null,
        stockQty: 10,
        outOfStock: false,
        images: [],
        description: '',
      });
      onMessage('Added new product. Edit details and press Save changes.');
      await onRefresh();
    } catch (err) {
      onMessage(err instanceof Error ? err.message : 'Could not add product.');
    } finally {
      setAdding(false);
    }
  };

  return (
    <div className="space-y-3">
      <button
        type="button"
        disabled={adding}
        onClick={handleAddProduct}
        className="sw-btn-primary inline-flex items-center gap-1.5"
      >
        {adding ? <Loader2 size={16} className="animate-spin" /> : <Plus size={16} />}
        <span>Add product</span>
      </button>

      {products.map((p) => (
        <ProductEditorCard
          key={`${p.id}-${p.updatedAt}`}
          product={p}
          settings={settings}
          onRefresh={onRefresh}
          onMessage={onMessage}
        />
      ))}
    </div>
  );
}
