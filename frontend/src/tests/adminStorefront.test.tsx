import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { App } from '../app/App';
import { ProductCard } from '../components/ProductCard';
import { demoUsers, seedProducts } from '../mocks/catalog';
import { productService } from '../services/catalog';
import { orderService } from '../services/orders';
import { useAuthStore } from '../stores/authStore';
import { shoppingScope } from '../services/shoppingSync';

vi.mock('../components/layout', async () => {
  const { Outlet } = await import('react-router-dom');
  return { MainLayout: Outlet, AdminLayout: Outlet };
});
vi.mock('../features/admin/AdminPages', async importOriginal => ({
  ...await importOriginal<typeof import('../features/admin/AdminPages')>(),
  AdminDashboard: () => <h1>Dashboard</h1>,
}));

const admin = demoUsers.find(user => user.role === 'ADMIN')!;
let client: QueryClient;
beforeEach(() => {
  vi.stubGlobal('scrollTo', vi.fn());
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  useAuthStore.setState({ ready: true, user: admin });
});
afterEach(() => {
  cleanup();
  client.clear();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  useAuthStore.setState({ user: null });
  shoppingScope.setState({ active: true });
});

function open(path: string) {
  render(<QueryClientProvider client={client}>
    <MemoryRouter initialEntries={[{ pathname: path, state: { from: '/checkout' } }]}><App /></MemoryRouter>
  </QueryClientProvider>);
}

it.each(['/cart', '/wishlist', '/account/addresses', '/account/orders', '/account/orders/other',
  '/checkout', '/checkout/success/other', '/payment/success', '/payment/cancel'])(
  'đưa admin từ %s về dashboard trước khi tải dữ liệu khách', async path => {
    const read = vi.spyOn(orderService, 'byId');
    const readAdmin = vi.spyOn(orderService, 'adminById');
    open(path);
    expect(await screen.findByText('Dashboard')).toBeInTheDocument();
    expect(read).not.toHaveBeenCalled();
    expect(readAdmin).not.toHaveBeenCalled();
  },
);

it('đăng nhập admin luôn vào dashboard kể cả khi xuất phát từ checkout', async () => {
  useAuthStore.setState({ user: null });
  open('/login');
  fireEvent.change(screen.getByPlaceholderText('example@domain.com'), { target: { value: admin.email } });
  fireEvent.change(screen.getByPlaceholderText('Nhập mật khẩu'), { target: { value: 'Demo@123' } });
  fireEvent.click(screen.getByRole('button', { name: 'ĐĂNG NHẬP' }));
  expect(await screen.findByText('Dashboard')).toBeInTheDocument();
});

it('admin xem được thẻ và chi tiết sản phẩm nhưng không có thao tác mua', async () => {
  const product = seedProducts[0];
  vi.spyOn(productService, 'bySlug').mockResolvedValue(product);
  open('/products/' + product.slug);
  await screen.findByTestId('product-main-image');
  render(<MemoryRouter><ProductCard product={product} /></MemoryRouter>);
  expect(screen.queryAllByRole('button', { name: /giỏ hàng|yêu thích|mua ngay|tăng số lượng/i })).toHaveLength(0);
});
