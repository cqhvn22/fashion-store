import type { CartItem, Product, ProductVariant } from '../types/models';
import { createUuid } from '../services/storage';
import { useAuthStore } from '../stores/authStore';

const key = 'fashionhub_buy_now';
interface Draft { owner?: string; expires: number; id: string; item: CartItem }

export function startBuyNow(product: Product, variant: ProductVariant, quantity = 1) {
  const draft: Draft = {
    id: createUuid(), owner: useAuthStore.getState().user?.id, expires: Date.now() + 30 * 60_000,
    item: {
      id: variant.id, productId: product.id, variantId: variant.id,
      productName: product.name, productSlug: product.slug,
      imageUrl: variant.imageUrl || variant.images?.[0]?.url || product.images[0]?.url || '',
      size: variant.size, color: variant.color, unitPrice: variant.price,
      quantity: Math.min(quantity, variant.stockQuantity), availableStock: variant.stockQuantity, selected: true,
    },
  };
  sessionStorage.setItem(key, JSON.stringify(draft));
  return '/checkout?mode=buy-now&draft=' + draft.id;
}

export function clearBuyNow() { sessionStorage.removeItem(key); }

export function readBuyNow(id: string | null): Draft | null {
  try {
    const draft: Draft | null = JSON.parse(sessionStorage.getItem(key) ?? 'null');
    const owner = useAuthStore.getState().user?.id;
    if (!id || draft?.id !== id || draft.expires <= Date.now() ||
        (draft.owner && draft.owner !== owner) || !draft.item?.variantId || !draft.item.productId ||
        !Number.isInteger(draft.item.quantity) || draft.item.quantity <= 0) return null;
    return draft;
  } catch { return null; }
}
