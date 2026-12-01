import { X } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { PublicProduct } from '../lib/api';
import { CATEGORY_PATTERNS } from '../shared/defaults';
import { formatMoney } from '../shared/types';

interface ProductModalProps {
  product: PublicProduct | null;
  currency: string;
  onClose: () => void;
  onAdd: (productId: string) => void;
}

export function ProductModal({
  product,
  currency,
  onClose,
  onAdd,
}: ProductModalProps) {
  const [photoIdx, setPhotoIdx] = useState(0);
  const [added, setAdded] = useState(false);

  useEffect(() => {
    setPhotoIdx(0);
    setAdded(false);
  }, [product?.id]);

  useEffect(() => {
    if (!product) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [product, onClose]);

  if (!product) return null;

  const images = product.images || [];
  const activeImg = images[photoIdx] || images[0];

  const handleAdd = () => {
    onAdd(product.id);
    setAdded(true);
    window.setTimeout(() => setAdded(false), 900);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0A0E19]/65 p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={product.name}
    >
      <div
        className="w-full max-w-lg overflow-hidden rounded-[32px] border border-[var(--line)] bg-[var(--surface)] text-[var(--ink)] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div
          className="relative aspect-[4/3] w-full overflow-hidden"
          style={{ background: CATEGORY_PATTERNS[product.cat] }}
        >
          {activeImg && (
            <img
              src={activeImg}
              alt={product.name}
              referrerPolicy="no-referrer"
              className="h-full w-full object-cover"
            />
          )}
          <span className="absolute bottom-3 left-3 rounded-full bg-[#080814]/70 px-3 py-1 text-xs font-medium text-white">
            {product.cat}
          </span>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close product details"
            className="absolute top-3 right-3 flex h-9 w-9 cursor-pointer items-center justify-center rounded-full border border-white/30 bg-[#080814]/60 text-white"
          >
            <X size={18} />
          </button>
        </div>

        {images.length > 1 && (
          <div className="flex gap-2 overflow-x-auto border-b border-[var(--line)] px-5 py-3">
            {images.map((src, i) => (
              <button
                key={`${src}-${i}`}
                type="button"
                onClick={() => setPhotoIdx(i)}
                className={`h-14 w-14 shrink-0 cursor-pointer overflow-hidden rounded-2xl border-2 p-0 ${
                  i === photoIdx ? 'border-[var(--accent)]' : 'border-transparent'
                }`}
              >
                <img
                  src={src}
                  alt=""
                  referrerPolicy="no-referrer"
                  className="h-full w-full object-cover"
                />
              </button>
            ))}
          </div>
        )}

        <div className="p-5">
          <h3 className="font-display text-2xl font-extrabold">{product.name}</h3>
          {product.description && (
            <p className="mt-2 text-sm text-[var(--muted)]">{product.description}</p>
          )}
          {typeof product.stockQty === 'number' && !product.outOfStock && (
            <p className="mt-2 text-xs font-medium text-[var(--muted)]">
              {product.stockQty <= 3
                ? `Only ${product.stockQty} left in stock`
                : `${product.stockQty} available`}
            </p>
          )}

          <div className="mt-5 flex items-center justify-between gap-3">
            <span className="font-display text-2xl font-extrabold">
              {formatMoney(product.priceCents, currency)}
            </span>
            <button
              type="button"
              disabled={product.outOfStock}
              onClick={handleAdd}
              className="sw-btn-primary px-6 py-3"
            >
              {product.outOfStock ? 'Sold out' : added ? 'Added' : 'Add to cart'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
