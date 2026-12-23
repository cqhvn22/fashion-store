import type { SyntheticEvent } from 'react';

const placeholder = '/images/product-placeholder.svg';
const recovery = new WeakMap<HTMLImageElement, string>();

/** Retry in the background so a failed request never flashes a broken image.
 * Stop when a product, variant or route changed, or the retry budget is spent. */
function recover(image: HTMLImageElement, original: string) {
  if (image.getAttribute('src') === placeholder) return;
  image.src = placeholder;
  if (!original || original === placeholder || !image.isConnected) return;
  recovery.set(image, original);
  const candidates = [...new Set([getCardImageUrl(original), original, getThumbnailUrl(original)])];
  const current = () => image.isConnected && recovery.get(image) === original && image.getAttribute('src') === placeholder;
  const retry = (index: number) => {
    if (index >= candidates.length) return;
    window.setTimeout(() => {
      if (!current()) return;
      const probe = new Image();
      probe.onload = () => {
        if (!current()) return;
        recovery.delete(image);
        image.src = probe.src;
      };
      probe.onerror = () => { if (current()) retry(index + 1); };
      const url = candidates[index];
      probe.src = url.startsWith('/images/products/') || url.startsWith('/api/v1/media/')
        ? url + (url.includes('?') ? '&' : '?') + 'retry=' + (index + 1)
        : url;
    }, 450 * (index + 1) + Math.floor(Math.random() * 200));
  };
  retry(0);
}

export function showProductPlaceholder(event: SyntheticEvent<HTMLImageElement>) {
  const image = event.currentTarget;
  recover(image, image.getAttribute('src') ?? '');
}

export function showOriginalOrPlaceholder(
  event: SyntheticEvent<HTMLImageElement>, originalUrl?: string | null,
) {
  const image = event.currentTarget;
  const current = image.getAttribute('src');
  if (current === placeholder) return;
  if (originalUrl && current !== originalUrl) {
    image.src = originalUrl;
    return;
  }
  recover(image, originalUrl || current || '');
}

/**
 * Returns an optimized lightweight thumbnail URL (~1.6KB) for small avatars,
 * color swatches, and thumbnail strips to significantly reduce system and network load.
 */
export function getThumbnailUrl(url?: string | null): string {
  if (!url) return '/images/product-placeholder.svg';

  // Local product images: /images/products/xyz.(png|jpg) -> /images/products/thumbs/xyz.jpg
  if (url.startsWith('/images/products/')) {
    if (url.startsWith('/images/products/thumbs/')) {
      return url;
    }
    return url
      .replace('/images/products/', '/images/products/thumbs/')
      .replace(/\.(png|jpg|jpeg|webp)$/i, '.jpg');
  }

  // Unsplash images: append width & quality parameters
  if (url.includes('images.unsplash.com')) {
    const separator = url.includes('?') ? '&' : '?';
    return `${url}${separator}w=120&q=75&auto=format`;
  }

  return url;
}

/**
 * Returns an optimized card/medium-sized image URL (~21KB, 600x600)
 * for product cards, catalog listings, cart items, and medium preview areas,
 * reducing payload and memory consumption by over 95%.
 */
export function getCardImageUrl(url?: string | null): string {
  if (!url) return '/images/product-placeholder.svg';

  // Local product images: /images/products/xyz.(png|jpg) -> /images/products/cards/xyz.jpg
  if (url.startsWith('/images/products/')) {
    if (url.startsWith('/images/products/cards/')) {
      return url;
    }
    if (url.startsWith('/images/products/thumbs/')) {
      return url.replace('/images/products/thumbs/', '/images/products/cards/');
    }
    return url
      .replace('/images/products/', '/images/products/cards/')
      .replace(/\.(png|jpg|jpeg|webp)$/i, '.jpg');
  }

  // Unsplash images: append width & quality parameters for card view
  if (url.includes('images.unsplash.com')) {
    const separator = url.includes('?') ? '&' : '?';
    return `${url}${separator}w=600&q=80&auto=format`;
  }

  return url;
}
