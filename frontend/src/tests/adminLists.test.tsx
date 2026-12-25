import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, expect, it, vi } from 'vitest';
import { AdminConversations, AdminOrders, AdminUsers } from '../features/admin/AdminPages';
import { AdminEmailCampaigns } from '../features/admin/AdminEmailCampaigns';
import { AdminReviews } from '../features/admin/AdminReviews';
import { httpClient } from '../services/httpClient';
import { localPage } from '../utils/pagination';

vi.mock('../services/httpClient', async importOriginal => ({
  ...await importOriginal<typeof import('../services/httpClient')>(),
  useDbAuth: true, useDbAi: true, useDbCatalog: true, useDbOrders: true,
}));

function mount(element: ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<MemoryRouter><QueryClientProvider client={client}>{element}</QueryClientProvider></MemoryRouter>);
}
const result = (data: unknown) => ({ data: { data } });
const date = '2026-01-01T12:00:00Z';
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

it('chỉ tải đánh giá của sản phẩm được mở', async () => {
  const get = vi.spyOn(httpClient, 'get').mockResolvedValueOnce(result(localPage([
    { productId: 'p1', productName: 'Polo', slug: 'polo', reviewCount: 12 },
  ], 1, 15))).mockResolvedValueOnce(result(localPage([
    { id: 'r1', rating: 4, content: 'Vải rất mềm', createdAt: date },
  ], 1, 10)));
  mount(<AdminReviews />);
  const button = await screen.findByRole('button', { name: /Polo.*12 đánh giá/ });
  expect(get).toHaveBeenCalledTimes(1);
  fireEvent.click(button);
  expect(await screen.findByText('Vải rất mềm')).toBeInTheDocument();
  expect(get).toHaveBeenLastCalledWith('/reviews/admin', expect.objectContaining({ params: { page: 1, productId: 'p1' } }));
  fireEvent.click(button);
  expect(screen.queryByText('Vải rất mềm')).not.toBeInTheDocument();
});

it('không tự mở hội thoại đầu, đóng chi tiết khi chuyển trang', async () => {
  const rows = Array.from({ length: 11 }, (_, i) => ({ id: 'c' + i, updatedAt: date, messageCount: 1 }));
  const get = vi.spyOn(httpClient, 'get').mockImplementation(async (url, config) =>
    result(url === '/admin/ai-conversations' ? localPage(rows, (config?.params as { page: number }).page, 10)
      : localPage([{ id: 'm', role: 'USER', content: 'Tìm áo', createdAt: date }], 1, 20)));
  mount(<AdminConversations />);
  const row = await screen.findByText(/#c2 ·/);
  expect(get).toHaveBeenCalledTimes(1);
  fireEvent.click(row);
  expect(await screen.findByText('Tìm áo')).toBeInTheDocument();
  expect(get).toHaveBeenLastCalledWith('/admin/ai-conversations/c2', expect.objectContaining({ params: { page: 1 } }));
  fireEvent.click(screen.getByText('Sau'));
  await screen.findByText(/#c10 ·/);
  expect(screen.queryByText('Tìm áo')).not.toBeInTheDocument();
  expect(get).toHaveBeenCalledTimes(3);
});

it('lọc tài khoản trên máy chủ và trở về trang đầu khi nhập từ khóa', async () => {
  const rows = Array.from({ length: 21 }, (_, i) => ({ id: String(i), fullName: 'Tên ' + i, role: 'USER' }));
  const get = vi.spyOn(httpClient, 'get').mockImplementation(async (_, config) =>
    result(localPage(rows, (config?.params as { page: number }).page, 20)));
  mount(<AdminUsers />);
  fireEvent.click(await screen.findByText('Sau'));
  await screen.findByText('Tên 20');
  fireEvent.change(screen.getByLabelText('Tìm người dùng'), { target: { value: '  Hưng ' } });
  await waitFor(() => expect(get).toHaveBeenLastCalledWith('/admin/users',
    expect.objectContaining({ params: { page: 1, q: 'Hưng' } })));
});

it('chỉ tải tóm tắt đơn theo trang và bộ lọc', async () => {
  const rows = Array.from({ length: 21 }, (_, i) => ({ id: String(i), orderCode: 'FH-' + i,
    status: 'PENDING', paymentMethod: 'COD', totalAmount: 100000, createdAt: date }));
  const get = vi.spyOn(httpClient, 'get').mockImplementation(async (_, config) =>
    result(localPage(rows, (config?.params as { page: number }).page, 20)));
  mount(<AdminOrders />);
  fireEvent.click(await screen.findByText('Sau'));
  await screen.findByText('FH-20');
  expect(screen.queryByText('FH-0')).not.toBeInTheDocument();
  fireEvent.change(screen.getByLabelText('Lọc trạng thái đơn'), { target: { value: 'REQUESTED' } });
  await waitFor(() => expect(get).toHaveBeenLastCalledWith('/admin/orders',
    expect.objectContaining({ params: { page: 1, q: '', status: 'REQUESTED' } })));
  expect(get).toHaveBeenCalledTimes(3);
});

it('nạp mẫu cũ để sửa, không gửi hoặc chọn sẵn người nhận', async () => {
  const post = vi.spyOn(httpClient, 'post');
  vi.spyOn(httpClient, 'get').mockImplementation(async url => {
    if (url === '/admin/email/campaigns') return result(localPage([{ id: 'old', subject: 'Bản cũ', createdAt: date }], 1, 10));
    if (url === '/admin/email/campaigns/old') return result({ subject: 'Bản cũ', body: 'Lời chào', title: 'Tiêu đề' });
    return result({ items: [], counts: { registered: 100, newsletter: 10 }, total: 110, configured: true });
  });
  mount(<AdminEmailCampaigns />);
  fireEvent.click(await screen.findByText('Nạp để sửa'));
  const body = await screen.findByDisplayValue('Lời chào');
  fireEvent.change(body, { target: { value: 'Lời chào mới' } });
  expect(screen.getByDisplayValue('Lời chào mới')).toBeInTheDocument();
  expect(screen.getByText('Duyệt trước khi gửi')).toBeDisabled();
  expect(post).not.toHaveBeenCalled();
});
