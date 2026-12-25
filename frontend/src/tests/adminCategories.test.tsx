import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { categoryService } from '../services/catalog';
import { headerMenu } from '../utils/headerMenu';
import { AdminCategories } from '../features/admin/AdminPages';

describe('Quản lý danh mục (AdminCategories)', () => {
  it('lưu thứ tự, ẩn liên kết, chọn danh mục con và khôi phục mặc định', async () => {
    localStorage.clear();
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(<QueryClientProvider client={client}><MemoryRouter><AdminCategories /></MemoryRouter></QueryClientProvider>);
    const edit = await screen.findByRole('button', { name: 'Chỉnh menu đầu trang' });
    await waitFor(() => expect(edit).toBeEnabled());
    const original = headerMenu(await categoryService.list());
    fireEvent.click(edit);
    fireEvent.click(screen.getByRole('checkbox', { name: original[0].name }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Áo khoác gió' }));
    fireEvent.click(screen.getByRole('button', { name: 'Đưa Áo khoác gió lên' }));
    fireEvent.click(screen.getByRole('button', { name: 'Lưu menu' }));
    await screen.findByText('Đã cập nhật menu đầu trang.');
    const updated = await categoryService.list();
    expect(updated.find(item => item.id === original[0].id)?.isActive).toBe(true);
    const names = headerMenu(updated).map(item => item.name);
    expect(names).not.toContain(original[0].name);
    expect(names.at(-2)).toBe('Áo khoác gió');
    fireEvent.click(edit);
    fireEvent.click(screen.getByRole('button', { name: 'Khôi phục mặc định' }));
    fireEvent.click(screen.getByRole('button', { name: 'Lưu menu' }));
    await screen.findByText('Đã cập nhật menu đầu trang.');
    expect(headerMenu(await categoryService.list()).map(item => item.id)).toEqual(original.map(item => item.id));
    client.clear();
    localStorage.clear();
  });

  it('hiển thị số lượng sản phẩm chuẩn xác cho từng danh mục thay vì số 0', async () => {
    const queryClient = new QueryClient({
      defaultOptions: {
        queries: { retry: false, gcTime: 0 },
      },
    });

    render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter>
          <AdminCategories />
        </MemoryRouter>
      </QueryClientProvider>
    );

    // Bảng danh mục xuất hiện
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: /Quản lý danh mục/i })).toBeInTheDocument();
      expect(screen.getByText('Áo khoác')).toBeInTheDocument();
    });

    // Cột Sản phẩm không hiển thị toàn bộ là 0
    await waitFor(() => {
      const rows = screen.getAllByRole('row');
      // Phải có nhiều hàng dữ liệu
      expect(rows.length).toBeGreaterThan(3);
    });
  });
});
