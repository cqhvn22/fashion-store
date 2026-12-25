import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CartItem, Product, User } from '../types/models';
import { useAuthStore } from '../stores/authStore';
import { useCartStore } from '../stores/cartStore';
import { useWishlistStore } from '../stores/wishlistStore';
import { clearBuyNow, readBuyNow, startBuyNow } from '../utils/buyNow';
import { changesBetween, consumeCart, flushShopping, mergeGuest, refreshShopping, setupShoppingSync, shoppingScope, useShoppingSync } from '../services/shoppingSync';
import { httpClient } from '../services/httpClient';
import { createUuid } from '../services/storage';

vi.mock('../services/httpClient', async importOriginal => ({
  ...await importOriginal<typeof import('../services/httpClient')>(),
  useDbAuth: true, useDbOrders: true, useDbCatalog: true,
}));
const user = { id: 'user-a' } as User;
const item: CartItem = {
  id: 'blue', productId: 'shirt', variantId: 'blue', quantity: 2, selected: false,
  productName: 'Áo xanh', productSlug: 'ao-xanh', size: 'L', color: 'Xanh',
  imageUrl: '', unitPrice: 190000, availableStock: 5,
};
const product = {
  id: 'shirt', name: 'Áo xanh', images: [], slug: 'ao-xanh',
  variants: [{ id: 'blue', color: 'Xanh', size: 'L', price: 190000, stockQuantity: 5 }],
} as unknown as Product;

let stop: (() => void) | undefined;
beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  useCartStore.persist.setOptions({ name: 'fashionhub_cart' });
  useWishlistStore.persist.setOptions({ name: 'fashionhub_wishlist' });
  useAuthStore.setState({ user: null, ready: true });
  useCartStore.setState({ items: [] });
  useWishlistStore.setState({ ids: [] });
});
afterEach(() => {
  stop?.();
  shoppingScope.setState({ active: true });
  stop = undefined;
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('Mua ngay', () => {
  it('mua riêng một biến thể đã có trong giỏ và không thay đổi lựa chọn', () => {
    useAuthStore.setState({ user });
    useCartStore.setState({ items: [item] });
    const url = startBuyNow(product, product.variants[0]);
    const id = new URL(url, 'https://shop.test').searchParams.get('draft');
    expect(readBuyNow(id)?.item).toMatchObject({ variantId: 'blue', quantity: 1, selected: true });
    expect(readBuyNow('old')).toBeNull();
    useAuthStore.setState({ user: { ...user, id: 'another' } });
    expect(readBuyNow(id)).toBeNull();
    useAuthStore.setState({ user });
    clearBuyNow();
    expect(readBuyNow(id)).toBeNull();
    expect(useCartStore.getState().items).toEqual([item]);
  });
  it('không dùng phiên cũ quá 30 phút', () => {
    const url = startBuyNow(product, product.variants[0]);
    const id = new URL(url, 'https://shop.test').searchParams.get('draft');
    vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 31 * 60_000);
    expect(readBuyNow(id)).toBeNull();
  });
  it('tạo mã trên HTTP qua LAN khi thiếu randomUUID', () => {
    vi.stubGlobal('crypto', { getRandomValues: crypto.getRandomValues.bind(crypto) });
    expect(createUuid()).toMatch(/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/);
  });
});

describe('Đồng bộ theo tài khoản', () => {
  it('không đồng bộ hoặc gộp giỏ khách vào tài khoản admin kể cả khi xem cửa hàng', async () => {
    const get = vi.spyOn(httpClient, 'get').mockRejectedValue(new Error('unexpected'));
    useCartStore.setState({ items: [item] });
    useWishlistStore.setState({ ids: ['shirt'] });
    useAuthStore.setState({ user: { ...user, role: 'ADMIN' } });
    stop = setupShoppingSync();
    shoppingScope.setState({ active: false });
    shoppingScope.setState({ active: true });
    await refreshShopping();
    expect(get).not.toHaveBeenCalled();
    expect(useShoppingSync.getState()).toEqual({ failed: false, loading: false });
    expect(localStorage.getItem('fashionhub_cart')).toContain('blue');
    expect(localStorage.getItem('fashionhub_wishlist')).toContain('shirt');
  });

  it('tạm ngừng đồng bộ ở trang quản trị và thử lại khi quay về cửa hàng', async () => {
    const get = vi.spyOn(httpClient, 'get').mockRejectedValue(new Error('offline'));
    useAuthStore.setState({ user: { ...user, role: 'USER' } });
    shoppingScope.setState({ active: false });
    stop = setupShoppingSync();
    window.dispatchEvent(new Event('focus'));
    await refreshShopping();
    expect(get).not.toHaveBeenCalled();
    shoppingScope.setState({ active: true });
    await refreshShopping();
    expect(useShoppingSync.getState().failed).toBe(true);
    shoppingScope.setState({ active: false });
    expect(useShoppingSync.getState()).toEqual({ failed: false, loading: false });
    get.mockResolvedValue({ data: { data: [] } });
    shoppingScope.setState({ active: true });
    await refreshShopping();
    expect(get).toHaveBeenCalledTimes(4);
    expect(useShoppingSync.getState().failed).toBe(false);
  });

  it('gộp giỏ khách theo SKU, giới hạn tồn và giữ các mục yêu thích khác', () => {
    const original = { items: [item], ids: ['x'] };
    const merged = mergeGuest(original, { items: [{ ...item, quantity: 4, selected: true }], ids: ['x','y'] });
    expect(merged.items).toEqual([{ ...item, quantity: 5, selected: true }]);
    expect(merged.ids).toEqual(['x','y']);
    expect(changesBetween(merged, original)).toEqual({
      cart: { blue: { variantId: 'blue', productId: 'shirt', quantity: 2, selected: false } },
      wishes: { y: false },
    });
  });
  it('gửi JSON khi thích và chỉ thử lại các thay đổi chưa được xác nhận', async () => {
    const key = 'fashionhub_pending_' + user.id;
    localStorage.setItem(key, JSON.stringify({
      cart: { blue: item }, wishes: { shirt: true, coat: true },
    }));
    const put = vi.spyOn(httpClient, 'put').mockResolvedValue({});
    const post = vi.spyOn(httpClient, 'post')
      .mockResolvedValueOnce({})
      .mockRejectedValueOnce(Object.assign(new Error('Unsupported Media Type'), { status: 415 }))
      .mockResolvedValue({});
    vi.spyOn(httpClient, 'get').mockImplementation(async url => ({
      data: { data: url === '/cart/items' ? [item] : url === '/wishlist/ids' ? ['shirt', 'coat'] : product },
    }));
    useAuthStore.setState({ user });
    stop = setupShoppingSync();
    await refreshShopping();
    expect(useShoppingSync.getState().failed).toBe(true);
    expect(JSON.parse(localStorage.getItem(key)!)).toEqual({ cart: {}, wishes: { coat: true } });
    await refreshShopping();
    expect(put).toHaveBeenCalledTimes(1);
    expect(post.mock.calls.map(([url, data]) => [url, data])).toEqual([
      ['/wishlist/shirt', {}], ['/wishlist/coat', {}], ['/wishlist/coat', {}],
    ]);
    expect(localStorage.getItem(key)).toBeNull();
    expect(useShoppingSync.getState().failed).toBe(false);
    expect(useWishlistStore.getState().ids).toEqual(['shirt', 'coat']);
  });

  it('thử lại khi mất kết nối, trừ đơn một lần và cô lập khi đổi tài khoản', async () => {
    let rows = [item];
    vi.spyOn(httpClient, 'get').mockImplementation(async url => ({
      data: { data: url === '/cart/items' ? rows : url === '/wishlist/ids' ? ['shirt'] : product },
    }));
    const put = vi.spyOn(httpClient, 'put').mockRejectedValueOnce(new Error('offline')).mockResolvedValue({});
    useAuthStore.setState({ user });
    stop = setupShoppingSync();
    await refreshShopping();
    expect(useCartStore.getState().items[0].id).toBe('blue');
    expect(useWishlistStore.getState().ids).toEqual(['shirt']);
    useCartStore.getState().updateQuantity('blue', 4);
    await vi.waitFor(() => expect(useShoppingSync.getState().failed).toBe(true));
    rows = [{ ...item, quantity: 4 }];
    await refreshShopping();
    await flushShopping();
    expect(put).toHaveBeenCalledTimes(2);
    expect(put.mock.calls[1][1]).toMatchObject({ quantity: 4 });
    consumeCart([{ variantId: 'blue', quantity: 1 }], user.id);
    expect(useCartStore.getState().items[0].quantity).toBe(3);
    expect(put).toHaveBeenCalledTimes(2);
    useAuthStore.setState({ user: null });
    expect(useCartStore.getState().items).toEqual([]);
    expect(useWishlistStore.getState().ids).toEqual([]);
    useAuthStore.setState({ user: { ...user, id: 'user-b' } });
    expect(useCartStore.getState().items).toEqual([]);
    expect(useWishlistStore.getState().ids).toEqual([]);
  });
});
