import { useNavigate } from 'react-router-dom';
import { startBuyNow } from '../utils/buyNow';
import { Check, ShoppingBag, X } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useCartStore } from '../stores/cartStore';
import type { Product, ProductVariant } from '../types/models';
import { formatCurrency, cleanProductTitle } from '../utils/format';
import { getCardImageUrl, showOriginalOrPlaceholder } from '../utils/images';

const addLabel = 'Thêm vào giỏ hàng';
const limitLabel = 'Đã đạt giới hạn tồn kho';

export function ProductQuickAdd({
  product,
  preferredColor,
  overlay = false,
}: {
  product: Product;
  preferredColor: string;
  overlay?: boolean;
}) {
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [feedback, setFeedback] = useState('');
  const trigger = useRef<HTMLButtonElement>(null);
  const variants = product.variants.filter((variant) => variant.isActive !== false);
  const available = product.status === 'ACTIVE' && variants.some((variant) => variant.stockQuantity > 0);
  const needsSelection = variants.length > 1;

  useEffect(() => {
    if (!feedback) return;
    const timeout = window.setTimeout(() => setFeedback(''), 2500);
    return () => window.clearTimeout(timeout);
  }, [feedback]);

  const dismiss = () => setOpen(false);

  const addVariant = (variant: ProductVariant) => {
    const cart = useCartStore.getState();
    const quantity = cart.items.find((item) => item.id === variant.id)?.quantity ?? 0;
    if (quantity >= variant.stockQuantity) {
      setFeedback(limitLabel);
      return;
    }
    cart.add(product, variant, 1);
    setFeedback('Đã thêm vào giỏ');
    dismiss();
  };

  return (
    <>
      <button
        ref={trigger}
        type="button"
        disabled={!available}
        aria-label={available ? `${addLabel} · ${product.name}` : `Hết hàng · ${product.name}`}
        aria-haspopup={available && needsSelection ? 'dialog' : undefined}
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          if (needsSelection) {
            setFeedback('');
            setOpen(true);
          } else {
            addVariant(variants[0]);
          }
        }}
        className={
          overlay
            ? 'flex w-full items-center justify-center gap-1.5 bg-ink/90 hover:bg-brand text-white backdrop-blur-sm px-1 py-2.5 text-[10px] sm:text-[11px] font-bold uppercase tracking-wider transition-all duration-200 disabled:bg-black/45 disabled:text-white/80'
            : 'mt-3 flex min-h-10 w-full items-center justify-center gap-1.5 border border-[#ccc] px-2 py-2 text-xs font-bold text-ink transition-colors enabled:hover:border-brand enabled:hover:bg-brand-light enabled:hover:text-brand disabled:bg-slate-50 disabled:text-slate-500'
        }
      >
        {feedback && feedback !== limitLabel
          ? <Check size={14} className={`shrink-0 ${overlay ? 'text-emerald-300' : 'text-emerald-700'}`} aria-hidden="true" />
          : <ShoppingBag size={14} className={overlay ? 'hidden shrink-0 sm:block' : 'shrink-0'} aria-hidden="true" />}
        {available ? feedback || (overlay ? 'Thêm giỏ' : addLabel) : 'Hết hàng'}
      </button>
      <span className="sr-only" role="status">{feedback && `${feedback} · ${product.name}`}</span>
      <button type="button" disabled={!available} aria-label={`Mua ngay · ${product.name}`}
        className={overlay
          ? 'w-full bg-white/95 text-ink hover:text-brand text-[10px] sm:text-[11px] uppercase font-bold py-2.5 disabled:hidden'
          : 'mt-2 w-full bg-ink py-2 text-white font-bold text-xs hover:bg-brand disabled:hidden'}
        onClick={event => {
          event.preventDefault();
          event.stopPropagation();
          if (needsSelection) setOpen(true);
          else navigate(startBuyNow(product, variants[0]));
        }}>Mua ngay</button>
      {open && <VariantDialog product={product} variants={variants} preferredColor={preferredColor}
        onDismiss={dismiss} onAdd={addVariant} trigger={trigger} />}
    </>
  );
}

function VariantDialog({ product, variants, preferredColor, onDismiss, onAdd, trigger }: {
  product: Product;
  variants: ProductVariant[];
  preferredColor: string;
  onDismiss: () => void;
  onAdd: (variant: ProductVariant) => void;
  trigger: React.RefObject<HTMLButtonElement | null>;
}) {
  const navigate = useNavigate();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const colors = [...new Set(variants.map((variant) => variant.color))];
  const [color, setColor] = useState(() => (
    variants.find((variant) => variant.stockQuantity > 0 && variant.color === preferredColor)
      ?? variants.find((variant) => variant.stockQuantity > 0)
      ?? variants[0]
  ).color);
  const [size, setSize] = useState<string>();
  const options = variants.filter((variant) => variant.color === color);
  const selected = size === undefined && options.length === 1
    ? options[0]
    : options.find((variant) => variant.size === size);
  const inCart = useCartStore((state) => state.items.find((item) => item.id === selected?.id)?.quantity ?? 0);
  const stockLimit = Boolean(selected && inCart >= selected.stockQuantity);
  const previewVariant = selected ?? options[0];
  const image = previewVariant?.imageUrl || previewVariant?.images?.[0]?.url || product.images[0]?.url;

  useEffect(() => {
    const dialog = dialogRef.current!;
    const opener = trigger.current;
    dialog.showModal();
    return () => {
      dialog.close();
      opener?.focus();
    };
  }, [trigger]);

  return createPortal(
    <dialog ref={dialogRef} aria-labelledby={titleId}
      onCancel={(event) => { event.preventDefault(); onDismiss(); }}
      onClick={(event) => { if (event.target === event.currentTarget) onDismiss(); }}
      className="m-auto max-h-[90dvh] w-11/12 max-w-md overflow-y-auto border border-[#e5e5e5] bg-white p-0 text-ink shadow-xl backdrop:bg-black/55"
    >
      <div className="p-5 sm:p-6">
        <div className="flex items-start gap-4 border-b border-[#eee] pb-4">
          <img src={getCardImageUrl(image)} alt="" onError={(event) => showOriginalOrPlaceholder(event, image)}
            className="h-20 w-16 shrink-0 bg-[#f4f4f4] object-cover" />
          <div className="min-w-0 flex-1">
            <h2 id={titleId} className="text-base font-bold leading-snug">{cleanProductTitle(product.name)}</h2>
            <p className="mt-1.5 text-base font-black text-brand" aria-live="polite">
              {!selected && product.minPrice !== product.maxPrice && 'Từ '}
              {formatCurrency(selected?.price ?? product.minPrice)}
            </p>
          </div>
          <button type="button" onClick={onDismiss} aria-label="Đóng chọn sản phẩm"
            className="-mr-1 -mt-1 shrink-0 p-1.5 text-ink hover:text-brand">
            <X size={20} />
          </button>
        </div>
        <fieldset className="mt-4">
          <legend className="form-label">Màu sắc</legend>
          <div className="flex flex-wrap gap-2">
            {colors.map((option) => (
              <button key={option} type="button" aria-pressed={color === option}
                disabled={!variants.some((variant) => variant.color === option && variant.stockQuantity > 0)}
                onClick={() => {
                  if (color !== option) {
                    setColor(option);
                    setSize(undefined);
                  }
                }}
                className="option-btn aria-pressed:border-brand aria-pressed:bg-brand-light aria-pressed:text-brand"
              >{option}</button>
            ))}
          </div>
        </fieldset>
        <fieldset className="mt-4">
          <legend className="form-label">Kích cỡ</legend>
          <div className="flex flex-wrap gap-2">
            {options.map((variant) => (
              <button key={variant.id} type="button" aria-pressed={selected?.id === variant.id}
                disabled={variant.stockQuantity <= 0}
                onClick={() => setSize(variant.size)}
                className="option-btn aria-pressed:border-brand aria-pressed:bg-brand-light aria-pressed:text-brand"
              >{variant.size}</button>
            ))}
          </div>
        </fieldset>
        <button type="button" className="btn-primary mt-5 w-full"
          disabled={!selected || stockLimit}
          onClick={() => { if (selected && !stockLimit) onAdd(selected); }}
        >
          <ShoppingBag size={16} aria-hidden="true" />
          {stockLimit ? limitLabel : selected ? addLabel : 'Chọn kích cỡ'}
        </button>
        <button type="button" className="mt-2 w-full bg-ink py-3 font-bold text-white disabled:opacity-50"
          disabled={!selected || selected.stockQuantity <= 0}
          onClick={() => { if (selected) navigate(startBuyNow(product, selected)); }}>Mua ngay</button>
      </div>
    </dialog>,
    document.querySelector('.shopfront[data-season]') ?? document.body,
  );
}
