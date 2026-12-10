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

    // Block địa chỉ đã lưu phải hiển thị
    await waitFor(() => {
      expect(screen.getByText(/ĐỊA CHỈ NHẬN HÀNG ĐÃ LƯU/)).toBeInTheDocument();
    });

    // Form phải được điền tự động từ địa chỉ mặc định
    await waitFor(() => {
      const recipientInput = screen.getByLabelText(/Họ tên người nhận/i) as HTMLInputElement;
      expect(recipientInput.value).toBe('Trần Văn A');
    });

    await waitFor(() => {
      const detailInput = screen.getByLabelText(/Địa chỉ chi tiết/i) as HTMLInputElement;
      expect(detailInput.value).toBe('123 Phố Cổ');
    });

    // Nút lưu địa chỉ phải hiện diện
    expect(screen.getByText('Lưu địa chỉ hiện tại vào sổ địa chỉ')).toBeInTheDocument();

    // Checkbox ghi nhớ địa chỉ phải hiện diện
    expect(
      screen.getByLabelText(/Ghi nhớ và lưu địa chỉ này vào sổ địa chỉ/i),
    ).toBeInTheDocument();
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

    // Điền form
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
    fireEvent.change(provinceSelect, { target: { value: 'Thành phố Hà Nội' } });

    const wardSelect = screen.getByLabelText(/Phường \/ Xã/i);
    fireEvent.change(wardSelect, { target: { value: 'Phường Ba Đình' } });

    // Bấm lưu địa chỉ
    const saveBtn = screen.getByText('Lưu địa chỉ hiện tại vào sổ địa chỉ');
    fireEvent.click(saveBtn);

    // Xác nhận thông báo thành công
    await waitFor(() => {
      expect(screen.getByText(/Đã lưu địa chỉ thành công vào sổ địa chỉ/i)).toBeInTheDocument();
    });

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
    await waitFor(() => expect(screen.getByLabelText(/Địa chỉ chi tiết/i)).toHaveValue('123 Phố Cổ'));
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

  it('tính lại đơn khi sửa hoặc xóa sản phẩm và giữ nguyên giỏ hàng', () => {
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
    const address = screen.getByLabelText(/Địa chỉ chi tiết/i);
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
