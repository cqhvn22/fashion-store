import { create } from 'zustand';
import { useAuthStore } from '../stores/authStore';
import { useCartStore, consolidateCartItems } from '../stores/cartStore';
import { useWishlistStore } from '../stores/wishlistStore';
import type { CartItem, Product } from '../types/models';
import { clearBuyNow } from '../utils/buyNow';
import { productService } from './catalog';
import { httpClient, useDbAuth, useDbCatalog, useDbOrders } from './httpClient';
import { broadcastSync, readLocal } from './storage';

const cart = useCartStore;
const wishes = useWishlistStore;
const remote = useDbAuth && useDbCatalog && useDbOrders;
export const useShoppingSync = create(() => ({ loading: false, failed: false }));
type Line = Pick<CartItem, 'productId' | 'variantId' | 'quantity' | 'selected'>;
type Basket = { items: CartItem[]; ids: string[] };
type Changes = { cart: Record<string, Line | null>; wishes: Record<string, boolean> };
const empty = (): Changes => ({ cart: {}, wishes: {} });
const current = (): Basket => ({ items: cart.getState().items, ids: wishes.getState().ids });
const line = ({ productId, variantId, quantity, selected }: Line): Line =>
  ({ productId, variantId, quantity, selected });

export function changesBetween(before: Basket, after: Basket): Changes {
  const changes = empty();
  const old = new Map(before.items.map(i => [i.variantId, i]));
  for (const item of after.items) {
    const prev = old.get(item.variantId);
    if (!prev || prev.quantity !== item.quantity || prev.selected !== item.selected)
      changes.cart[item.variantId] = line(item);
    old.delete(item.variantId);
  }
  for (const id of old.keys()) changes.cart[id] = null;
  for (const id of before.ids) if (!after.ids.includes(id)) changes.wishes[id] = false;
  for (const id of after.ids) if (!before.ids.includes(id)) changes.wishes[id] = true;
  return changes;
}

export function mergeGuest(account: Basket, guest: Basket): Basket {
  return {
    items: consolidateCartItems([...account.items, ...guest.items]),
    ids: [...new Set([...account.ids, ...guest.ids])],
  };
}

function cached(suffix: string): Basket {
  const items = readLocal<{state?: {items: CartItem[]}}>('fashionhub_cart' + suffix, {}).state?.items ?? [];
  const ids = readLocal<{state?: {ids: string[]}}>('fashionhub_wishlist' + suffix, {}).state?.ids ?? [];
  return { items: consolidateCartItems(items), ids };
}

async function loadBasket(signal: AbortSignal): Promise<Basket> {
  const [lines, wishlist] = await Promise.all([
    httpClient.get<{data: Line[]}>('/cart/items', { signal }),
    httpClient.get<{data: string[]}>('/wishlist/ids', { signal }),
  ]);
  const existing = current();
  const products = new Map<string, Promise<Product | null>>();
  const items = await Promise.all(lines.data.data.map(async row => {
    const saved = existing.items.find(item => item.variantId === row.variantId && item.productId === row.productId);
    if (saved && saved.quantity === row.quantity && saved.selected === row.selected) return saved;
    if (!products.has(row.productId)) {
      products.set(row.productId, productService.byId(row.productId, signal).catch(error => {
        // An archived product must not block the rest of the account.
        if (error?.status === 404) return null;
        throw error;
      }));
    }
    const product = await products.get(row.productId);
    if (!product) return null;
    const variant = product.variants.find(v => v.id === row.variantId);
    if (!variant) return null;
    return {
      ...line(row), id: row.variantId, productName: product.name, productSlug: product.slug,
      imageUrl: variant.imageUrl || product.images[0]?.url || '', size: variant.size, color: variant.color,
      unitPrice: variant.price, availableStock: variant.stockQuantity,
    };
  }));
  return { items: items.filter(item => item !== null), ids: wishlist.data.data };
}

let applying = false;
function apply(basket: Basket) {
  applying = true;
  try {
    cart.setState({ items: basket.items });
    wishes.setState({ ids: basket.ids });
  } finally { applying = false; }
}

// Only send changed variants and products. Absolute quantities can be retried after a lost response.
class AccountSync {
  readonly abort = new AbortController();
  readonly pendingKey: string;
  readonly guestKey: string;
  pending: Changes;
  revision = 0;
  inFlight: Changes = empty();
  writing?: Promise<void>;
  reading?: Promise<void>;

  constructor(readonly userId: string) {
    this.pendingKey = 'fashionhub_pending_' + userId;
    this.guestKey = 'fashionhub_merge_' + userId;
    this.pending = readLocal(this.pendingKey, empty());
  }

  remember(changes: Changes) {
    Object.assign(this.pending.cart, changes.cart);
    Object.assign(this.pending.wishes, changes.wishes);
    localStorage.setItem(this.pendingKey, JSON.stringify({
      cart: { ...this.inFlight.cart, ...this.pending.cart },
      wishes: { ...this.inFlight.wishes, ...this.pending.wishes },
    }));
    this.revision++;
  }

  flush(): Promise<void> {
    if (this.writing) return this.writing;
    if (!Object.keys(this.pending.cart).length && !Object.keys(this.pending.wishes).length) return Promise.resolve();
    this.writing = this.writeChanges().finally(() => {
      this.writing = undefined;
      if (!this.abort.signal.aborted && !useShoppingSync.getState().failed &&
          (Object.keys(this.pending.cart).length || Object.keys(this.pending.wishes).length)) return this.flush();
    });
    return this.writing;
  }

  private async writeChanges() {
    const signal = this.abort.signal;
    let changed = false;
    while (!signal.aborted) {
      const batch = this.pending;
      if (!Object.keys(batch.cart).length && !Object.keys(batch.wishes).length) break;
      this.inFlight = batch;
      this.pending = empty();
      try {
        for (const [id, item] of Object.entries(batch.cart)) {
          const url = '/cart/items/variant/' + encodeURIComponent(id);
          if (item) await httpClient.put(url, item, { signal });
          else await httpClient.delete(url, { signal });
          // A later wishlist failure must not replay a confirmed cart quantity.
          delete batch.cart[id];
        }
        for (const [id, add] of Object.entries(batch.wishes)) {
          const url = '/wishlist/' + encodeURIComponent(id);
          if (!add) await httpClient.delete(url, { signal });
          else {
            // CatalogResource consumes JSON. Axios sends form data for a null POST.
            try { await httpClient.post(url, {}, { signal }); }
            catch (error) {
              if ((error as { status?: number }).status !== 404) throw error;
            }
          }
          delete batch.wishes[id];
        }
        changed = true;
      } catch (error) {
        if (!signal.aborted) {
          this.pending = {
            cart: { ...batch.cart, ...this.pending.cart },
            wishes: { ...batch.wishes, ...this.pending.wishes },
          };
          localStorage.setItem(this.pendingKey, JSON.stringify(this.pending));
          useShoppingSync.setState({ failed: true });
        }
        throw error;
      } finally { this.inFlight = empty(); }
    }
    if (changed && !signal.aborted) {
      localStorage.removeItem(this.pendingKey);
      broadcastSync('shopping:' + this.userId);
    }
  }

  refresh() {
    if (this.reading) return this.reading;
    this.reading = this.read().catch(() => {
      if (!this.abort.signal.aborted) useShoppingSync.setState({ failed: true });
    }).finally(() => {
      this.reading = undefined;
      if (!this.abort.signal.aborted) useShoppingSync.setState({ loading: false });
    });
    return this.reading;
  }

  private async read() {
    const { signal } = this.abort;
    await this.flush();
    if (signal.aborted) return;
    const revision = this.revision;
    const account = await loadBasket(signal);
    if (signal.aborted || revision !== this.revision || this.writing) return;
    const guest = readLocal<Basket | null>(this.guestKey, null);
    const next = guest ? mergeGuest(account, guest) : account;
    if (guest) {
      this.remember(changesBetween(account, next));
      localStorage.removeItem(this.guestKey);
    }
    apply(next);
    await this.flush();
    if (!signal.aborted) useShoppingSync.setState({ failed: false });
  }
}

let session: AccountSync | undefined;
export const refreshShopping = () => session?.refresh();
export async function flushShopping() {
  const active = session;
  if (!active) return;
  await active.flush();
  if (active !== session || useShoppingSync.getState().failed)
    throw new Error('Vui lòng đồng bộ lại giỏ hàng trước khi thanh toán.');
}

export function consumeCart(items: Pick<CartItem, 'variantId' | 'quantity'>[], userId: string) {
  if (useAuthStore.getState().user?.id !== userId) return;
  // The server has already debited these quantities in the order transaction.
  if (session) session.revision++;
  applying = true;
  try { cart.getState().consumeOrderedItems(items); }
  finally { applying = false; }
  broadcastSync('shopping:' + userId);
}

// The admin panel shares authentication with the shop, but does not own a basket.
export const shoppingScope = create(() => ({ active: true }));

export function setupShoppingSync() {
  let owner: string | undefined;
  const select = () => {
    const { ready, user } = useAuthStore.getState();
    if (user?.role === 'ADMIN' || !shoppingScope.getState().active) {
      session?.abort.abort();
      session = undefined;
      useShoppingSync.setState({ loading: false, failed: false });
      return;
    }
    if (!ready || (owner === user?.id && (!owner || session || !remote))) return;
    if (owner && owner !== user?.id) clearBuyNow();
    session?.abort.abort();
    session = undefined;
    owner = user?.id;
    const suffix = owner ? '_' + owner : '';
    cart.persist.setOptions({ name: 'fashionhub_cart' + suffix });
    wishes.persist.setOptions({ name: 'fashionhub_wishlist' + suffix });
    let basket = cached(suffix);
    if (owner) {
      const guest = cached('');
      if (remote) session = new AccountSync(owner);
      if (guest.items.length || guest.ids.length) {
        if (session) {
          const prior = readLocal<Basket>(session.guestKey, { items: [], ids: [] });
          localStorage.setItem(session.guestKey, JSON.stringify(mergeGuest(prior, guest)));
        } else basket = mergeGuest(basket, guest);
        localStorage.removeItem('fashionhub_cart');
        localStorage.removeItem('fashionhub_wishlist');
      }
    }
    apply(basket);
    useShoppingSync.setState({ loading: Boolean(session), failed: false });
    void session?.refresh();
  };
  const enqueue = (changes: Changes) => {
    if (!session || applying) return;
    session.remember(changes);
    if (useShoppingSync.getState().failed) {
      void session.refresh();
      return;
    }
    void session.flush().catch(() => { /* pending operations are retried on reconnect */ });
  };
  const stopCart = cart.subscribe((next, prev) => enqueue(changesBetween(
    { items: prev.items, ids: [] }, { items: next.items, ids: [] })));
  const stopWishes = wishes.subscribe((next, prev) => enqueue(changesBetween(
    { items: [], ids: prev.ids }, { items: [], ids: next.ids })));
  const stopScope = shoppingScope.subscribe(select);
  const stopAuth = useAuthStore.subscribe(select);
  select();
  const retry = () => { if (!document.hidden) void refreshShopping(); };
  window.addEventListener('online', retry);
  window.addEventListener('focus', retry);
  const timer = window.setInterval(retry, 60_000);
  return () => {
    session?.abort.abort();
    session = undefined;
    stopCart(); stopWishes(); stopAuth(); stopScope();
    window.removeEventListener('online', retry);
    window.removeEventListener('focus', retry);
    window.clearInterval(timer);
  };
}
