import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { MemoryRouter, Route, Routes, useNavigate } from 'react-router-dom';
import { CartPage, CheckoutPage, SuccessPage } from '../features/checkout/CheckoutPages';
import { addressService } from '../services/addresses';
import { orderService } from '../services/orders';
import { useAuthStore } from '../stores/authStore';
import { useCartStore } from '../stores/cartStore';
import type { Address } from '../types/models';

// jsdom does not implement native modal methods.
HTMLDialogElement.prototype.showModal ??= function () { this.open = true; };
HTMLDialogElement.prototype.close ??= function () { this.open = false; };

afterEach(cleanup);

const mockUser = {
  id: 'test-user-1',
  fullName: 'Trần Văn A',
  email: 'user@fashionhub.vn',
  phone: '0901234567',
  role: 'USER' as const,
  status: 'ACTIVE' as const,
  createdAt: new Date().toISOString(),
};

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem('fashionhub_auth', JSON.stringify({ state: { user: mockUser }, version: 0 }));
  useCartStore.setState({
    items: [
      {
        id: 'cart-item-1',
        productId: 'prod-01',
        productSlug: 'ao-thun-co-tron',
        variantId: 'var-01',
        productName: 'Áo thun cổ tròn',
        color: 'Trắng',
        size: 'L',
        unitPrice: 199000,
        quantity: 1,
        selected: true,
        imageUrl: 'https://example.com/img.jpg',
      },
    ],
  });
  useAuthStore.setState({
    user: mockUser,
  });
});

describe('Chức năng địa chỉ đã lưu trong thanh toán', () => {
  it('hiển thị danh sách địa chỉ đã lưu và tự động điền địa chỉ mặc định', async () => {
    const mockAddress: Address = {
      id: 'addr-01',
      recipientName: 'Trần Văn A',
      phone: '0901234567',
      province: 'Thành phố Hà Nội',
      ward: 'Phường Hoàn Kiếm',
      detail: '123 Phố Cổ',
      isDefault: true,
    };
    await addressService.save('test-user-1', mockAddress);

    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <MemoryRouter>
        <QueryClientProvider client={client}>
          <CheckoutPage />
        </QueryClientProvider>
      </MemoryRouter>,
    );

    expect(await screen.findByText('123 Phố Cổ, Phường Hoàn Kiếm, Thành phố Hà Nội')).toBeInTheDocument();
    expect(screen.getByText('Trần Văn A')).toBeInTheDocument();
    expect(screen.getByText('0901234567')).toBeInTheDocument();
    expect(screen.getByText('Mặc định')).toBeInTheDocument();
    expect(screen.queryByLabelText(/Họ tên người nhận/i)).not.toBeInTheDocument();
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
    const note = screen.getByLabelText(/Ghi chú đơn hàng/);
    expect(note).toHaveAttribute('rows', '2');
    fireEvent.change(note, { target: { value: 'Gọi trước khi giao' } });
    fireEvent.click(screen.getByRole('button', { name: /Thêm địa chỉ mới/ }));
    expect(screen.getByLabelText(/Địa chỉ chi tiết/)).toHaveValue('');
    fireEvent.click(screen.getByRole('button', { name: 'Hủy' }));
    expect(note).toHaveValue('Gọi trước khi giao');
    expect(screen.queryByLabelText(/Địa chỉ chi tiết/)).not.toBeInTheDocument();
  });

  it('sửa địa chỉ trực tiếp, không nhân đôi bản ghi hoặc làm mất ghi chú', async () => {
    await addressService.save(mockUser.id, { id: 'home', recipientName: 'Nguyễn A', phone: '0987654321',
      detail: 'Số 12', province: 'Thành phố Hà Nội', ward: 'Phường Ba Đình', isDefault: true });
    render(<MemoryRouter><QueryClientProvider client={new QueryClient()}><CheckoutPage /></QueryClientProvider></MemoryRouter>);
    const edit = await screen.findByRole('button', { name: 'Sửa' });
    const note = screen.getByLabelText(/Ghi chú đơn hàng/);
    fireEvent.change(note, { target: { value: 'Giao buổi sáng' } });
    fireEvent.click(edit);
    const dialog = within(screen.getByRole('dialog', { name: 'Sửa địa chỉ' }));
    const detail = dialog.getByLabelText(/Địa chỉ chi tiết/);
    expect(detail).toHaveValue('Số 12');
    fireEvent.change(detail, { target: { value: 'Số 68' } });
    fireEvent.click(dialog.getByRole('button', { name: 'Cập nhật và dùng' }));
    expect(await screen.findByText(/Số 68,/)).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(note).toHaveValue('Giao buổi sáng');
    expect(await addressService.list(mockUser.id)).toMatchObject([{ id: 'home', detail: 'Số 68', isDefault: true }]);
    expect(await orderService.list(mockUser.id)).toHaveLength(0);
  });

  it('dùng địa chỉ mới một lần hoặc lưu làm mặc định từ popup', async () => {
    await addressService.save(mockUser.id, { id: 'home', recipientName: 'Nguyễn A', phone: '0987654321',
      detail: 'Số 12', province: 'Thành phố Hà Nội', ward: 'Phường Ba Đình', isDefault: true });
    render(<MemoryRouter><QueryClientProvider client={new QueryClient()}><CheckoutPage /></QueryClientProvider></MemoryRouter>);
    fireEvent.click(await screen.findByRole('button', { name: 'Thêm địa chỉ mới' }));
    fireEvent.change(screen.getByLabelText(/Tỉnh \/ Thành phố/), { target: { value: 'ha noi' } });
    fireEvent.click(screen.getByRole('option', { name: 'Thành phố Hà Nội' }));
    fireEvent.change(screen.getByLabelText(/Phường \/ Xã/), { target: { value: 'ba dinh' } });
    fireEvent.click(screen.getByRole('option', { name: 'Phường Ba Đình' }));
    fireEvent.change(screen.getByLabelText(/Địa chỉ chi tiết/), { target: { value: 'Số 98' } });
    fireEvent.click(screen.getByLabelText('Lưu vào sổ địa chỉ'));
    fireEvent.click(screen.getByRole('button', { name: 'Dùng cho đơn này' }));
    expect(await screen.findByText(/Số 98,/)).toBeInTheDocument();
    expect(await addressService.list(mockUser.id)).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: 'Sửa' }));
    fireEvent.click(screen.getByLabelText('Lưu vào sổ địa chỉ'));
    fireEvent.click(screen.getByLabelText('Đặt làm địa chỉ mặc định'));
    fireEvent.click(screen.getByRole('button', { name: 'Lưu và dùng' }));
    expect(await screen.findByText('Mặc định')).toBeInTheDocument();
    const saved = await addressService.list(mockUser.id);
    expect(saved).toHaveLength(2);
    expect(saved.filter(item => item.isDefault)).toMatchObject([{ detail: 'Số 98' }]);
    expect(await orderService.list(mockUser.id)).toHaveLength(0);
  });

  it('gửi đúng người nhận của địa chỉ được chọn, kể cả khi khác hồ sơ', async () => {
    const home = { id: 'home', recipientName: 'Nguyễn A', phone: '0987654321', detail: 'Số 12',
      province: 'Thành phố Hà Nội', ward: 'Phường Ba Đình', isDefault: true };
    const office = { ...home, id: 'office', recipientName: 'Nguyễn B', phone: '0902222222', detail: 'Số 34', isDefault: false };
    await addressService.save(mockUser.id, home);
    await addressService.save(mockUser.id, office);
    render(<MemoryRouter><QueryClientProvider client={new QueryClient()}><CheckoutPage /></QueryClientProvider></MemoryRouter>);
    expect(await screen.findByText('Nguyễn A')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Thay đổi' }));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: /^Nguyễn B/ }));
    expect(screen.queryByText('Mặc định')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Xác nhận đặt hàng' }));
    await waitFor(async () => expect((await orderService.list(mockUser.id))[0]?.shippingAddress)
      .toMatchObject({ recipientName: 'Nguyễn B', phone: '0902222222', detail: 'Số 34' }));
    expect(await addressService.list(mockUser.id)).toHaveLength(2);
  });

  it('cho phép lưu địa chỉ hiện tại vào sổ địa chỉ', async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <MemoryRouter>
        <QueryClientProvider client={client}>
          <CheckoutPage />
        </QueryClientProvider>
      </MemoryRouter>,
    );

    fireEvent.click(await screen.findByRole('button', { name: 'Văn phòng' }));
    expect(screen.getByRole('button', { name: 'Văn phòng' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByLabelText('Lưu vào sổ địa chỉ')).toBeChecked();
    fireEvent.change(screen.getByLabelText(/Họ tên người nhận/i), {
      target: { value: 'Lê Thị B' },
    });
    fireEvent.change(screen.getByLabelText(/Số điện thoại/i), {
      target: { value: '0912345678' },
    });
    fireEvent.change(screen.getByLabelText(/Địa chỉ chi tiết/i), {
      target: { value: '456 Phố Mới' },
    });

    // Chọn Tỉnh và Phường hợp lệ
    const provinceSelect = screen.getByLabelText(/Tỉnh \/ Thành phố/i);
    fireEvent.change(provinceSelect, { target: { value: 'ha noi' } });
    fireEvent.click(screen.getByRole('option', { name: 'Thành phố Hà Nội' }));
    const wardSelect = screen.getByLabelText(/Phường \/ Xã/i);
    fireEvent.change(wardSelect, { target: { value: 'ba dinh' } });
    fireEvent.keyDown(wardSelect, { key: 'Enter' });
    expect(wardSelect).toHaveValue('Phường Ba Đình');
    fireEvent.click(screen.getByRole('button', { name: 'Lưu ngay' }));
    expect(await screen.findByText('Đã lưu địa chỉ vào sổ địa chỉ.')).toBeInTheDocument();
    expect(screen.getByText('Văn phòng')).toBeInTheDocument();

    // Kiểm tra trong service địa chỉ đã được lưu
    const saved = await addressService.list('test-user-1');
    expect(saved.some((item) => item.recipientName === 'Lê Thị B')).toBe(true);
  });
});

describe('Chỉnh sản phẩm trong phần thanh toán', () => {
  it('trừ số lượng đã đặt và quay lại giỏ hàng từ trang ghi nhận đơn', async () => {
    const [shirt] = useCartStore.getState().items;
    const socks = { ...shirt, id: 'cart-item-2', variantId: 'var-02', productName: 'Tất nam' };
    const hat = { ...shirt, id: 'cart-item-3', variantId: 'var-03', productName: 'Mũ', selected: false };
    const jacket = { ...shirt, id: 'cart-item-4', variantId: 'var-04', productName: 'Áo khoác' };
    useCartStore.setState({ items: [{ ...shirt, quantity: 2 }, socks, hat, jacket] });
    await addressService.save(mockUser.id, {
      recipientName: mockUser.fullName,
      phone: mockUser.phone,
      province: 'Thành phố Hà Nội',
      ward: 'Phường Hoàn Kiếm',
      detail: '123 Phố Cổ',
      isDefault: true,
    });
    function BackButton() {
      const navigate = useNavigate();
      return <button onClick={() => navigate(-1)}>Quay lại</button>;
    }
    render(
      <MemoryRouter initialEntries={['/cart', '/checkout']} initialIndex={1}>
        <QueryClientProvider client={new QueryClient()}>
          <BackButton />
          <Routes>
            <Route path="/cart" element={<CartPage />} />
            <Route path="/checkout" element={<CheckoutPage />} />
            <Route path="/checkout/success/:orderId" element={<SuccessPage />} />
          </Routes>
        </QueryClientProvider>
      </MemoryRouter>,
    );
    expect(await screen.findByText(/123 Phố Cổ/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Giảm số lượng Áo thun/ }));
    fireEvent.click(screen.getByRole('button', { name: /Xóa Tất nam/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Xác nhận đặt hàng' }));
    expect(await screen.findByRole('heading', { name: 'Đã ghi nhận đơn hàng!' })).toBeInTheDocument();
    expect(useCartStore.getState().items).toEqual([shirt, socks, hat]);

    fireEvent.click(screen.getByRole('button', { name: 'Quay lại' }));
    expect(screen.getByRole('heading', { name: 'Giỏ hàng' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Xác nhận đặt hàng' })).not.toBeInTheDocument();
    expect(await orderService.list(mockUser.id)).toHaveLength(1);
  });

  it('tính lại đơn khi sửa hoặc xóa sản phẩm và giữ nguyên giỏ hàng', async () => {
    const [shirt] = useCartStore.getState().items;
    const originalCart = [
      { ...shirt, availableStock: 2 },
      { ...shirt, id: 'cart-item-2', variantId: 'var-02', productName: 'Tất nam', unitPrice: 101000 },
    ];
    useCartStore.setState({ items: originalCart });
    const originalSavedCart = localStorage.getItem('fashionhub_cart');
    render(
      <MemoryRouter>
        <QueryClientProvider client={new QueryClient()}>
          <CheckoutPage />
        </QueryClientProvider>
      </MemoryRouter>,
    );

    const summary = within(screen.getByRole('complementary'));
    const decrease = summary.getByRole('button', { name: /Giảm số lượng Áo thun cổ tròn/ });
    const increase = summary.getByRole('button', { name: /Tăng số lượng Áo thun cổ tròn/ });
    const address = await screen.findByLabelText(/Địa chỉ chi tiết/i);
    fireEvent.change(address, { target: { value: '456 Phố Mới' } });

    expect(decrease).toBeDisabled();
    expect(summary.getByText(/^330\.000 ₫$/)).toBeInTheDocument();
    fireEvent.click(increase);
    expect(useCartStore.getState().items).toEqual(originalCart);
    expect(increase).toBeDisabled();
    expect(summary.getAllByText(/^499\.000 ₫$/)).toHaveLength(2);
    expect(summary.getByText(/^0 ₫$/)).toBeInTheDocument();

    fireEvent.click(decrease);
    expect(decrease).toBeDisabled();
    fireEvent.click(summary.getByRole('button', { name: /Xóa Tất nam/ }));
    expect(summary.queryByText('Tất nam')).not.toBeInTheDocument();
    expect(summary.getByText(/^229\.000 ₫$/)).toBeInTheDocument();
    expect(summary.getByText(/^30\.000 ₫$/)).toBeInTheDocument();
    expect(address).toHaveValue('456 Phố Mới');

    fireEvent.click(summary.getByRole('button', { name: /Xóa Áo thun cổ tròn/ }));
    expect(screen.getByText('Chưa có sản phẩm để thanh toán')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Về giỏ hàng' })).toHaveAttribute('href', '/cart');
    expect(useCartStore.getState().items).toEqual(originalCart);
    expect(localStorage.getItem('fashionhub_cart')).toBe(originalSavedCart);
  });
});
