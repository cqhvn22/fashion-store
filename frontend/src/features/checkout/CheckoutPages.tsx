import { clearBuyNow, readBuyNow } from '../../utils/buyNow';
import { flushShopping, consumeCart } from '../../services/shoppingSync';
import { createUuid } from '../../services/storage';
import { zodResolver } from '@hookform/resolvers/zod';
import { useQueryClient } from '@tanstack/react-query';
import { Banknote, CheckCircle2, Minus, QrCode, Plus, Trash2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { EmptyState, ErrorState, PageHeading } from '../../components/common';
import { checkoutSchema, DeliveryFields, type AddressType, type CheckoutValues } from './DeliveryFields';
import { AddressDialog, SavedAddressCard, typeKey, type AddressModal } from './SavedAddressCard';
import { orderService, paymentMethodLabel, shippingFeeFor } from '../../services/orders';
import { loyaltyService } from '../../services/loyalty';
import { productService } from '../../services/catalog';
import { useAuthStore } from '../../stores/authStore';
import { useCartStore } from '../../stores/cartStore';
import { cartSubtotal, formatCurrency } from '../../utils/format';
import { getCardImageUrl, showOriginalOrPlaceholder } from '../../utils/images';
import { useQuery } from '@tanstack/react-query';
import { readLocal, writeLocal } from '../../services/storage';
import { readCheckoutDraft, saveCheckoutDraft } from '../../services/checkoutDraft';
import { addressService, sameAddress } from '../../services/addresses';
import { PayosPaymentModal } from '../../components/PayosPaymentModal';
import { useDbAuth, useDbCatalog, useDbOrders } from '../../services/httpClient';
import type { Address, CartItem, Product } from '../../types/models';
export function CartPage() {
  const items = useCartStore((state) => state.items);
  const update = useCartStore((state) => state.updateQuantity);
  const toggle = useCartStore((state) => state.toggle);
  const remove = useCartStore((state) => state.remove);
  const selected = items.filter((item) => item.selected);
  const subtotal = cartSubtotal(selected);
  return (
    <div className="container-shell py-10">
      <PageHeading
        eyebrow="GIỎ HÀNG"
        title="Giỏ hàng"
        description={`${items.length} sản phẩm trong giỏ`}
      />
      {items.length === 0 ? (
        <EmptyState
          title="Giỏ hàng đang trống"
          description="Hãy chọn vài món đồ thật hợp với bạn."
          action={
            <Link className="btn-primary inline-block" to="/products">
              Khám phá sản phẩm
            </Link>
          }
        />
      ) : (
        <div className="grid lg:grid-cols-[1fr_340px] gap-6">
          <div className="space-y-3">
            {items.map((item) => (
              <article key={item.id} className="panel flex gap-4">
                <input
                  aria-label={`Chọn ${item.productName}`}
                  type="checkbox"
                  checked={item.selected}
                  onChange={() => toggle(item.id)}
                  className="accent-brand self-center"
                />
                <Link to={`/products/${item.productSlug}`} className="shrink-0">
                  <img
                    src={getCardImageUrl(item.imageUrl)}
                    alt={item.productName}
                    onError={(e) => showOriginalOrPlaceholder(e, item.imageUrl)}
                    className="w-20 h-24 md:w-28 md:h-32 object-cover rounded"
                  />
                </Link>
                <div className="flex-1 min-w-0">
                  <Link
                    to={`/products/${item.productSlug}`}
                    className="font-semibold hover:text-brand line-clamp-2"
                  >
                    {item.productName}
                  </Link>
                  <p className="text-sm text-slate-500 mt-1">
                    {item.color} / {item.size}
                  </p>
                  <strong className="text-brand block mt-2">
                    {formatCurrency(item.unitPrice)}
                  </strong>
                  <div className="flex justify-between items-center mt-3">
                    <div className="quantity-control">
                      <button aria-label="Giảm" onClick={() => update(item.id, item.quantity - 1)}>
                        <Minus size={14} />
                      </button>
                      <span>{item.quantity}</span>
                      <button aria-label="Tăng" onClick={() => update(item.id, item.quantity + 1)}>
                        <Plus size={14} />
                      </button>
                    </div>
                    <button
                      aria-label="Xóa sản phẩm"
                      onClick={() => remove(item.id)}
                      className="text-slate-400 hover:text-red-500"
                    >
                      <Trash2 size={18} />
                    </button>
                  </div>
                  {item.availableStock !== undefined && item.quantity > item.availableStock && (
                    <p className="field-error mt-2">Số lượng này hiện chưa đủ hàng.</p>
                  )}
                </div>
              </article>
            ))}
          </div>
          <aside className="summary-card h-fit">
            <h2 className="text-xl font-bold mb-5">Tóm tắt đơn hàng</h2>
            <div className="flex justify-between text-sm mb-3">
              <span>Sản phẩm đã chọn ({selected.length})</span>
              <span>{formatCurrency(subtotal)}</span>
            </div>
            <div className="flex justify-between text-sm mb-5">
              <span>Phí vận chuyển dự kiến</span>
              <span>
                {shippingFeeFor(subtotal) === 0 ? 'Miễn phí' : formatCurrency(shippingFeeFor(subtotal))}
              </span>
            </div>
            <div className="flex justify-between border-t pt-5 font-bold text-lg">
              <span>Tạm tính</span>
              <span className="text-brand">
                {formatCurrency(subtotal + (selected.length ? shippingFeeFor(subtotal) : 0))}
              </span>
            </div>
            <Link
              to="/checkout"
              className={`btn-primary block text-center mt-6 ${!selected.length ? 'pointer-events-none opacity-50' : ''}`}
            >
              Tiến hành thanh toán
            </Link>
            <p className="text-xs text-slate-500 mt-3">
              Giá và số lượng sẽ được kiểm tra khi bạn đặt hàng.
            </p>
          </aside>
        </div>
      )}
    </div>
  );
}
function applyCatalogToCheckout(items: CartItem[], products?: Product[]) {
  if (!products) return items;
  const productsById = new Map(products.map((product) => [product.id, product]));
  return items.map((item) => {
    const product = productsById.get(item.productId);
    if (!product) return item;
    const variant = product.variants.find((entry) => entry.id === item.variantId);
    if (!variant) return { ...item, availableStock: 0 };
    return {
      ...item,
      unitPrice: variant.price,
      availableStock: variant.stockQuantity,
      imageUrl: variant.imageUrl || product.images[0]?.url || item.imageUrl,
    };
  });
}

export function CheckoutPage() {
  const [params] = useSearchParams();
  const immediate = params.get('mode') === 'buy-now';
  const [buyDraft] = useState(() => immediate ? readBuyNow(params.get('draft')) : null);
  const [checkoutItems, setCheckoutItems] = useState(() =>
    immediate ? (buyDraft ? [buyDraft.item] : []) : useCartStore.getState().items.filter(item => item.selected));
  const productIds = [...new Set(checkoutItems.map((item) => item.productId))];
  const {
    data: currentProducts,
    isPending: checkingPrices,
    error: pricingError,
    refetch: refreshProducts,
  } = useQuery({
    queryKey: ['checkout-current-products', productIds],
    queryFn: () => Promise.all(productIds.map((id) => productService.byId(id))),
    enabled: useDbCatalog && productIds.length > 0,
  });
  const items = applyCatalogToCheckout(checkoutItems, currentProducts);
  const user = useAuthStore((state) => state.user);
  const navigate = useNavigate();
  const client = useQueryClient();
  const [serverError, setServerError] = useState('');
  const [saveSuccess, setSaveSuccess] = useState('');
  const [selectedAddressId, setSelectedAddressId] = useState('');
  const [rememberAddress, setRememberAddress] = useState(true);
  const [paymentMethod, setPaymentMethod] = useState<'COD' | 'PAYOS'>('COD');
  const submittingOrder = useRef(false);
  const orderRecorded = useRef(false);
  const addressPrefilled = useRef(false);
  const checkoutKey = useRef(buyDraft?.id ?? createUuid());
  const { data: addresses = [], isLoading: addressesLoading, error: addressesError } = useQuery({
    queryKey: ['addresses', user?.id],
    queryFn: () => addressService.list(user!.id),
    enabled: Boolean(user),
  });
  const saved = user && !useDbAuth
    ? readLocal<Address[]>(`fashionhub_addresses_${user.id}`, []).find(
        (address) => address.isDefault,
      )
    : undefined;
  const draft = user && !useDbAuth ? readCheckoutDraft(user.id) : null;
  const form = useForm<CheckoutValues>({
    resolver: zodResolver(checkoutSchema),
    defaultValues: {
      recipientName: draft?.recipientName ?? saved?.recipientName ?? user?.fullName ?? '',
      phone: draft?.phone ?? saved?.phone ?? user?.phone ?? '',
      province: draft?.province ?? saved?.province ?? '',
      ward: draft?.ward ?? saved?.ward ?? '',
      detail: draft?.detail ?? saved?.detail ?? '',
      note: draft?.note ?? '',
    },
  });
  const { register, handleSubmit, watch, reset, getValues, trigger, formState: { errors, isSubmitting } } = form;
  useEffect(() => {
    if (!user || useDbAuth) return;
    const subscription = watch((value) => {
      saveCheckoutDraft(user.id, {
        recipientName: value.recipientName ?? '',
        phone: value.phone ?? '',
        province: value.province ?? '',
        ward: value.ward ?? '',
        detail: value.detail ?? '',
        note: value.note ?? '',
      });
    });
    return () => subscription.unsubscribe();
  }, [user, watch]);
  const [addressType, setAddressType] = useState<AddressType>('Nhà riêng');
  const [savingAddress, setSavingAddress] = useState(false);
  const defaultAddress = addresses.find(item => item.isDefault) ?? addresses[0];
  const [modal, setModal] = useState<AddressModal | null>(null);
  const [temporaryAddress, setTemporaryAddress] = useState<Address>();
  const selectedAddress = temporaryAddress ?? addresses.find(item => item.id === selectedAddressId);
  const chooseAddress = (address: Address) => {
    const { recipientName, phone, province, ward, detail } = address;
    reset({ recipientName, phone, province, ward, detail, note: getValues('note') });
    setTemporaryAddress(address.id ? undefined : address);
    setSelectedAddressId(address.id ?? '');
    setSaveSuccess('');
    setModal(null);
  };
  useEffect(() => {
    if (addressesLoading || !user) return;
    // A refresh may update a saved address, but must never replace a new address being typed.
    const address = addressPrefilled.current ? selectedAddress : defaultAddress;
    addressPrefilled.current = true;
    if (!address) return;
    if (!sameAddress(address, getValues())) {
      const { recipientName, phone, province, ward, detail } = address;
      reset({ recipientName, phone, province, ward, detail, note: getValues('note') });
    }
    setSelectedAddressId(address.id ?? '');
  }, [addressesLoading, defaultAddress, selectedAddress, user, getValues, reset]);
  const saveCurrentAddress = async (address: Address, type = addressType) => {
    if (!user) throw new Error('Vui lòng đăng nhập lại.');
    const existing = address.id ? undefined : addresses.find(item => sameAddress(item, address));
    const savedAddress = existing && (!address.isDefault || existing.isDefault) ? existing :
      await addressService.save(user.id, {
        ...address, id: address.id ?? existing?.id,
        isDefault: address.isDefault ?? !addresses.length,
      });
    if (savedAddress.id) writeLocal(typeKey(user.id, savedAddress.id), type);
    const key = ['addresses', user.id];
    await client.cancelQueries({ queryKey: key });
    client.setQueryData<Address[]>(key, (previous = []) => [
      savedAddress,
      ...previous.filter(item => item.id !== savedAddress.id)
        .map(item => savedAddress.isDefault ? { ...item, isDefault: false } : item),
    ]);
    void client.invalidateQueries({ queryKey: key });
    addressPrefilled.current = true;
    if (submittingOrder.current) setSelectedAddressId(savedAddress.id ?? '');
    else chooseAddress(savedAddress);
  };
  const saveNewAddress = async () => {
    if (!await trigger(['recipientName', 'phone', 'province', 'ward', 'detail'], { shouldFocus: true })) return;
    setServerError('');
    setSavingAddress(true);
    try {
      const { recipientName, phone, province, ward, detail } = getValues();
      await saveCurrentAddress({ recipientName: recipientName.trim(), phone, province, ward, detail: detail.trim() });
      setSaveSuccess('Đã lưu địa chỉ vào sổ địa chỉ.');
    } catch (error) {
      setServerError(error instanceof Error ? error.message : 'Không lưu được địa chỉ.');
    } finally { setSavingAddress(false); }
  };
  const subtotal = cartSubtotal(items);
  const tierQuote = useQuery({ queryKey: ['loyalty-quote', user?.id, subtotal], staleTime: 0, refetchOnWindowFocus: true, queryFn: () => loyaltyService.quote(subtotal), enabled: useDbOrders && subtotal > 0 });
  const checkoutLocked = isSubmitting || orderRecorded.current || savingAddress || addressesLoading;
  const hasStockShortage = items.some((item) => item.quantity > (item.availableStock ?? Infinity));
  const changeQuantity = (item: CartItem, difference: number) => {
    setCheckoutItems((current) => current.map((line) => line.id === item.id
      ? { ...line, quantity: Math.max(1, Math.min(line.quantity + difference, item.availableStock ?? Infinity)) }
      : line));
    setServerError('');
  };
  if (!items.length)
    return (
      <div className="container-shell py-10">
        <EmptyState
          title="Chưa có sản phẩm để thanh toán"
          action={
            <Link className="btn-primary inline-block" to="/cart">
              Về giỏ hàng
            </Link>
          }
        />
      </div>
    );
  return (
    <div className="container-shell checkout-screen py-6 sm:py-9">
      <PageHeading
        title="Thanh toán"
        description={immediate ? "Mua ngay · Giỏ hàng của bạn được giữ nguyên." : "Vui lòng kiểm tra thông tin trước khi đặt hàng."}
      />
      <form
        onSubmit={handleSubmit(async ({ note, ...address }) => {
          if (modal || checkoutLocked || submittingOrder.current || orderRecorded.current || !items.length) return;
          if (!user) {
            navigate('/login', { state: { from: '/checkout' } });
            return;
          }
          submittingOrder.current = true;
          setServerError('');
          try {
            if (immediate && !readBuyNow(buyDraft?.id ?? null)) throw new Error('Phiên mua ngay đã hết hạn. Vui lòng chọn lại sản phẩm.');
            if (!immediate) await flushShopping();
            let confirmedItems = items;
            if (useDbCatalog) {
              const { data: freshProducts } = await refreshProducts({ throwOnError: true });
              confirmedItems = applyCatalogToCheckout(checkoutItems, freshProducts);
              if (confirmedItems.some((item, index) => item.unitPrice > items[index].unitPrice)) {
                setServerError('Giá sản phẩm đã thay đổi. Vui lòng xem lại tổng tiền rồi xác nhận lần nữa.');
                return;
              }
            }
            if (confirmedItems.some((item) => item.quantity > (item.availableStock ?? Infinity))) {
              setServerError('Tồn kho đã thay đổi. Vui lòng chỉnh lại số lượng trước khi đặt hàng.');
              return;
            }
            if (!selectedAddress && rememberAddress && user) await saveCurrentAddress(address);
            const order = await orderService.create({ userId: user.id, items: confirmedItems, address, note,
              paymentMethod, fromCart: !immediate, idempotencyKey: checkoutKey.current });
            orderRecorded.current = true;
            if (immediate) clearBuyNow();
            else consumeCart(order.items, user.id);
            client.setQueryData(['order', order.id], order);
            void client.invalidateQueries();
            navigate(`/checkout/success/${order.id}`, {
              replace: true,
              state: { showPayment: order.paymentMethod === 'PAYOS' },
            });
          } catch (error) {
            setServerError(error instanceof Error ? error.message : 'Đặt hàng thất bại.');
          } finally {
            submittingOrder.current = false;
          }
        })}
        className="checkout-form"
      >
        <div className="panel delivery-panel">
          <fieldset disabled={checkoutLocked}>
            <legend className="checkout-heading">Thông tin nhận hàng</legend>
            {addressesLoading ? (
              <p role="status" className="text-sm">Đang tải địa chỉ nhận hàng…</p>
            ) : selectedAddress && user ? (
              <>
                <SavedAddressCard address={selectedAddress} userId={user.id} open={setModal} />
                {saveSuccess && <p className="mt-2 text-sm text-emerald-700" role="status">{saveSuccess}</p>}
                {(errors.recipientName || errors.phone || errors.province || errors.ward || errors.detail) && (
                  <p className="field-error" role="alert">Địa chỉ này chưa hợp lệ. Vui lòng chọn địa chỉ khác hoặc thêm địa chỉ mới.</p>
                )}
              </>
            ) : (
              <>
                {addressesError && <p className="field-error mb-3">Không tải được sổ địa chỉ. Bạn có thể nhập trực tiếp bên dưới.</p>}
                {defaultAddress && (
                  <div className="flex items-center justify-between gap-3 mb-4 text-sm">
                    <strong className="font-semibold">Địa chỉ mới</strong>
                    <button type="button" className="delivery-link" onClick={() => chooseAddress(defaultAddress)}>Dùng địa chỉ đã lưu</button>
                  </div>
                )}
                <DeliveryFields form={form} addressType={addressType} setAddressType={setAddressType} />
                {user && (
                  <div className="flex flex-wrap items-center justify-between gap-2 mt-4 text-sm">
                    <label className="inline-flex items-center gap-2 cursor-pointer">
                      <input type="checkbox" className="size-4 accent-brand" checked={rememberAddress}
                        onChange={(event) => setRememberAddress(event.target.checked)} />
                      Lưu vào sổ địa chỉ
                    </label>
                    {rememberAddress && (
                      <button type="button" className="delivery-link" onClick={saveNewAddress}>
                        {savingAddress ? 'Đang lưu…' : 'Lưu ngay'}
                      </button>
                    )}
                  </div>
                )}
              </>
            )}
          </fieldset>
          <label className="delivery-field mt-5">
            <span>Ghi chú đơn hàng <span className="font-normal text-ink-muted">(không bắt buộc)</span></span>
            <textarea rows={2} className="field resize-y" {...register('note')}
              placeholder="Ví dụ: Giao giờ hành chính, gọi trước khi giao..." />
            {errors.note && <span className="field-error">{errors.note.message}</span>}
          </label>
          <fieldset className="payment-options" disabled={checkoutLocked}>
            <legend className="checkout-heading">Phương thức thanh toán</legend>
            <label data-selected={paymentMethod === 'COD'}>
              <input type="radio" name="paymentMethod" value="COD" checked={paymentMethod === 'COD'}
                onChange={() => setPaymentMethod('COD')} className="accent-brand" />
              <Banknote size={24} strokeWidth={1.5} aria-hidden="true" />
              <span><strong>Thanh toán khi nhận hàng (COD)</strong>
                <small>Thanh toán trực tiếp cho người giao hàng.</small></span>
            </label>
            <label data-selected={paymentMethod === 'PAYOS'} aria-disabled={!useDbOrders}>
              <input type="radio" name="paymentMethod" value="PAYOS" checked={paymentMethod === 'PAYOS'}
                disabled={!useDbOrders} onChange={() => setPaymentMethod('PAYOS')} className="accent-brand" />
              <QrCode size={24} strokeWidth={1.5} aria-hidden="true" />
              <span><strong>Chuyển khoản ngân hàng qua PayOS</strong>
                <small>{useDbOrders ? 'Quét mã QR hoặc chuyển khoản sau khi đặt hàng.' : 'Cần kết nối hệ thống đơn hàng để sử dụng.'}</small></span>
            </label>
          </fieldset>
        </div>
        <aside className="summary-card h-fit">
          <h2 className="checkout-heading">Đơn hàng của bạn</h2>
          {items.map((item) => {
            const productUrl = `/products/${item.productSlug || item.productId}`;
            const variantLabel = `${item.productName} (${item.color} / ${item.size})`;
            const availableStock = item.availableStock ?? Infinity;
            return (
              <div key={item.id} className="flex gap-3 border-b py-3">
                <Link
                  to={productUrl}
                  className="shrink-0 hover:opacity-80 transition-opacity"
                  title={`Xem chi tiết ${item.productName}`}
                >
                  <img
                    src={getCardImageUrl(item.imageUrl)}
                    alt={item.productName}
                    onError={(e) => showOriginalOrPlaceholder(e, item.imageUrl)}
                    className="w-14 h-16 object-cover rounded"
                  />
                </Link>
                <div className="text-sm flex-1 min-w-0">
                  <div className="flex flex-wrap justify-between items-start gap-x-3 gap-y-1">
                    <Link
                      to={productUrl}
                      className="flex-1 min-w-[7rem] hover:text-brand hover:underline font-bold text-ink"
                      title={`Xem chi tiết ${item.productName}`}
                    >
                      <strong className="line-clamp-2">{item.productName}</strong>
                    </Link>
                    <span className="font-medium whitespace-nowrap">
                      {formatCurrency(item.unitPrice * item.quantity)}
                    </span>
                  </div>
                  <p className="text-slate-500">
                    {item.color} / {item.size}
                  </p>
                  <div className="flex flex-wrap justify-between items-center gap-2 mt-2">
                    <div className="quantity-control" role="group" aria-label={`Số lượng ${variantLabel}`}>
                      <button
                        type="button"
                        aria-label={`Giảm số lượng ${variantLabel}`}
                        disabled={checkoutLocked || item.quantity <= 1}
                        onClick={() => changeQuantity(item, -1)}
                      >
                        <Minus size={14} />
                      </button>
                      <span aria-live="polite">{item.quantity}</span>
                      <button
                        type="button"
                        aria-label={`Tăng số lượng ${variantLabel}`}
                        disabled={checkoutLocked || item.quantity >= availableStock}
                        onClick={() => changeQuantity(item, 1)}
                      >
                        <Plus size={14} />
                      </button>
                    </div>
                    <button
                      type="button"
                      aria-label={`Xóa ${variantLabel}`}
                      disabled={checkoutLocked}
                      className="inline-flex items-center gap-1.5 py-2 text-xs font-medium text-brand hover:underline disabled:opacity-30"
                      onClick={() => {
                        setCheckoutItems((current) => current.filter((line) => line.id !== item.id));
                        setServerError('');
                      }}
                    >
                      <Trash2 size={14} aria-hidden="true" />
                      Xóa
                    </button>
                  </div>
                  {item.quantity > availableStock && (
                    <p className="field-error mt-2">
                      {availableStock <= 0 ? 'Biến thể này đã hết hàng. Vui lòng xóa khỏi đơn.' : `Chỉ còn ${availableStock} sản phẩm. Vui lòng giảm số lượng.`}
                    </p>
                  )}
                </div>
              </div>
            );
          })}
          <div className="flex justify-between text-sm mt-5">
            <span>Tạm tính</span>
            <span>{formatCurrency(subtotal)}</span>
          </div>
          <div className="flex justify-between text-sm mt-3">
            <span>Vận chuyển</span>
            <span>{formatCurrency(shippingFeeFor(subtotal))}</span>
          </div>
          {(tierQuote.data?.discountAmount ?? 0) > 0 && <div className="flex justify-between text-sm mt-3 text-brand"><span>Ưu đãi thành viên</span><span>−{formatCurrency(tierQuote.data!.discountAmount)}</span></div>}
          <div className="flex justify-between font-bold text-lg mt-5 pt-5 border-t">
            <span>Tổng dự kiến</span>
            <span className="text-brand">
              {formatCurrency(subtotal + shippingFeeFor(subtotal) - (tierQuote.data?.discountAmount ?? 0))}
            </span>
          </div>
          {pricingError && <p className="field-error mt-4">Không cập nhật được giá sản phẩm. Vui lòng thử lại.</p>}
          {serverError && <p className="field-error mt-4">{serverError}</p>}
          <button disabled={checkoutLocked || hasStockShortage || (useDbCatalog && (checkingPrices || !!pricingError))} className="btn-primary w-full mt-6">
            {isSubmitting ? 'Đang xử lý...' : paymentMethod === 'PAYOS' ? 'Đặt hàng và hiện mã QR' : 'Xác nhận đặt hàng'}
          </button>
          <p className="text-xs text-slate-500 mt-3">
            Vui lòng kiểm tra địa chỉ và sản phẩm trước khi xác nhận.
          </p>
        </aside>
      </form>
      {modal && user && (
        <AddressDialog key={modal.view} modal={modal} open={setModal} close={() => setModal(null)}
          userId={user.id} selectedId={selectedAddressId} addresses={addresses} addressType={addressType}
          initial={{ recipientName: user.fullName ?? '', phone: user.phone ?? '', province: '', ward: '', detail: '' }}
          onSelect={chooseAddress}
          onApply={async (item, type, remember) => {
            if (remember) {
              await saveCurrentAddress(item, type);
              setSaveSuccess(item.id ? 'Đã cập nhật địa chỉ nhận hàng.' : 'Đã lưu địa chỉ vào sổ địa chỉ.');
            } else {
              chooseAddress(item);
            }
            setAddressType(type);
            setRememberAddress(remember);
          }} />
      )}
    </div>
  );
}
export function SuccessPage() {
  const userId = useAuthStore(state => state.user?.id);
  const { orderId } = useParams();
  const { state } = useLocation();
  const [showPayment, setShowPayment] = useState(state?.showPayment === true);
  const { data: order, error } = useQuery({
    queryKey: ['order', orderId, userId],
    queryFn: () => orderService.byId(orderId!),
    enabled: !!orderId,
  });
  if (error) return <div className="container-shell py-16"><ErrorState error={error} /></div>;
  if (!order) return <p className="container-shell py-16">Đang tải đơn hàng…</p>;
  return (
    <div className="container-shell py-16">
      {orderId && showPayment && (
        <PayosPaymentModal orderId={orderId} onClose={() => setShowPayment(false)} />
      )}
      <div className="max-w-xl mx-auto bg-white text-center p-8 md:p-12 rounded">
        <CheckCircle2 size={58} className="text-green-600 mx-auto mb-5" />
        <h1 className="text-2xl font-bold">Đã ghi nhận đơn hàng!</h1>
        <p className="text-slate-500 mt-3">
          Đơn của bạn đang chờ xác nhận. Theo dõi trạng thái để biết tiến trình xử lý.
        </p>
        {order && (
          <div className="bg-slate-50 rounded p-5 text-left mt-7 space-y-2 text-sm">
            <p>
              Mã đơn: <strong>{order.orderCode}</strong>
            </p>
            <p>
              Tổng tiền: <strong>{formatCurrency(order.totalAmount)}</strong>
            </p>
            <p>
              Thanh toán: <strong>{paymentMethodLabel(order.paymentMethod)}</strong>
            </p>
          </div>
        )}
        <div className="flex flex-wrap justify-center gap-3 mt-7">
          <Link className="btn-primary" to={`/account/orders/${orderId}`}>
            Xem đơn hàng
          </Link>
          <Link className="btn-outline" to="/products">
            Tiếp tục mua sắm
          </Link>
        </div>
      </div>
    </div>
  );
}

export function PaymentReturnPage({ cancelled = false }: { cancelled?: boolean }) {
  const userId = useAuthStore(state => state.user?.id);
  const [params] = useSearchParams();
  const orderId = params.get('orderId');
  const { data: order, error, isPending, refetch } = useQuery({
    queryKey: ['order', orderId, userId],
    queryFn: () => orderService.byId(orderId!),
    enabled: !!orderId && useDbOrders,
    refetchInterval: (query) => query.state.data?.paymentStatus === 'PENDING' ? 4000 : false,
    refetchOnWindowFocus: 'always',
  });
  const paid = order?.paymentStatus === 'PAID';
  return <div className="container-shell py-16">
    <div className="mx-auto max-w-xl bg-white p-8 text-center md:p-12">
      <CheckCircle2 size={52} className={`mx-auto mb-5 ${paid ? 'text-emerald-600' : 'text-slate-400'}`} />
      <h1 className="text-2xl font-bold">
        {order?.paymentStatus === 'REFUNDED' ? 'Đã hoàn tiền' : order?.status === 'CANCELLED' ? 'Đơn hàng đã hủy' :
          paid ? 'Đã nhận thanh toán' : cancelled ? 'Bạn đã rời trang thanh toán' : 'Đang kiểm tra thanh toán'}
      </h1>
      {!orderId || !useDbOrders ? <p className="mt-3 text-slate-600">Không tìm thấy mã đơn hàng để kiểm tra. Bạn có thể xem trạng thái trong tài khoản.</p> :
        error ? <p className="mt-3 text-red-700">Chưa tải được trạng thái đơn hàng. Vui lòng thử lại.</p> :
        isPending ? <p className="mt-3 text-slate-600">Đang tải thông tin đơn hàng…</p> :
        <div className="mt-5 space-y-2 text-sm text-slate-600">
          <p>Đơn hàng <strong className="text-ink">{order?.orderCode}</strong> · {formatCurrency(order?.totalAmount ?? 0)}</p>
          <p>{order?.cancellation?.status === 'APPROVED' ? 'Cửa hàng đang xử lý hoàn tiền.' :
            order?.paymentStatus === 'REFUNDED' ? 'Vui lòng kiểm tra tài khoản nhận tiền.' :
            paid ? 'Cửa hàng đã xác nhận khoản thanh toán của bạn.' :
            order?.status === 'CANCELLED' ? 'Đơn hàng đã bị hủy.' :
            cancelled ? 'Đơn hàng chưa được thanh toán. Bạn có thể xem lại đơn hàng để tiếp tục hoặc hủy.' :
            'Đơn hàng chưa được xác nhận thanh toán. Trang sẽ tự kiểm tra lại trạng thái.'}</p>
        </div>}
      <div className="mt-7 flex flex-wrap justify-center gap-3">
        {orderId && <Link className="btn-primary" to={`/account/orders/${orderId}`}>Xem đơn hàng</Link>}
        {orderId && <button type="button" className="btn-outline" onClick={() => void refetch()}>Kiểm tra lại</button>}
        <Link className="btn-outline" to="/products">Tiếp tục mua sắm</Link>
      </div>
    </div>
  </div>;
}
