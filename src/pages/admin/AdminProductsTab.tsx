import { ImagePlus, Loader2, Plus, Save, Trash2, X } from 'lucide-react';
import { useState } from 'react';
import {
  adminCreateProduct,
  adminDeleteProduct,
  adminUpdateProduct,
  adminUploadImage,
} from '../../lib/api';
import { CATEGORIES } from '../../shared/defaults';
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
  const [outOfStock, setOutOfStock] = useState(Boolean(product.outOfStock));
  const [images, setImages] = useState<string[]>(product.images || []);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const priceCents = majorToCents(Number(price));
  const costCents = cost.trim() === '' ? null : majorToCents(Number(cost));
  const stockQty =
    stock.trim() === '' ? null : Math.max(0, Math.round(Number(stock) || 0));
  const marginCents = costCents != null ? priceCents - costCents : null;
  const lowThreshold = settings.lowStockThreshold ?? 3;

  const handleSave = async () => {
    setSaving(true);
    try {
      await adminUpdateProduct(product.id, {
        name: name.trim() || product.name,
        cat,
        priceCents,
        costCents,
        stockQty,
        outOfStock,
        images,
        description: description.trim(),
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
    setUploading(true);
    try {
      const nextImages = [...images];
      for (const file of Array.from(files).slice(0, 8 - nextImages.length)) {
        const url = await adminUploadImage(file, 'products');
        nextImages.push(url);
      }
      setImages(nextImages);
      await adminUpdateProduct(product.id, { images: nextImages });
      onMessage(`Uploaded photo(s) for "${name}".`);
      await onRefresh();
    } catch (err) {
      onMessage(err instanceof Error ? err.message : 'Photo upload failed.');
    } finally {
      setUploading(false);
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

  return (
    <div className="sw-card-surface space-y-3 p-4">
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
        Short description (optional)
        <input
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="Fabric, sizing notes, or colors"
          className="sw-admin-input mt-1"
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

      {/* Multiple Photos */}
      <div className="space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          {images.length === 0 ? (
            <span className="flex h-16 w-16 items-center justify-center rounded-2xl bg-[var(--bg)] text-center text-[11px] text-[var(--muted)]">
              No photo
            </span>
          ) : (
            images.map((src, idx) => (
              <div key={`${src}-${idx}`} className="relative h-16 w-16">
                <img
                  src={src}
                  alt=""
                  referrerPolicy="no-referrer"
                  className="h-16 w-16 rounded-2xl object-cover"
                />
                <button
                  type="button"
                  onClick={() => removePhoto(idx)}
                  aria-label="Remove photo"
                  className="absolute -top-1.5 -right-1.5 flex h-5 w-5 cursor-pointer items-center justify-center rounded-full border-0 bg-[#12151F] text-white"
                >
                  <X size={12} />
                </button>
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
              <span>{uploading ? 'Uploading…' : 'Add photo(s)'}</span>
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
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
