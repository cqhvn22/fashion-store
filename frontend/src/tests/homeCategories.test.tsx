import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AdminHomeCategories } from '../features/admin/AdminHomeCategories';
import { HomePage } from '../features/catalog/CatalogPages';
import { homeCategoryService } from '../services/homeCategories';
import { categoryService } from '../services/catalog';
import { featuredCategoryService } from '../services/featuredCategories';

describe('Quản lý danh mục hiển thị Trang chủ (Home Category Showcases)', () => {
  it('xếp danh mục con theo số lượng đã bán và ưu tiên thứ tự ghim do admin lưu', async () => {
    await featuredCategoryService.save([]);
    const categories = await categoryService.list();
    const automatic = await featuredCategoryService.list();
    expect(automatic.length).toBeGreaterThan(1);
    expect(automatic.every((item) => categories.find((category) => category.id === item.id)?.parentId))
      .toBe(true);
    expect(automatic.map((item) => item.soldCount)).toEqual(
      automatic.map((item) => item.soldCount).sort((a, b) => b - a),
    );
    const [first, second] = automatic;
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(<QueryClientProvider client={client}><MemoryRouter><AdminHomeCategories /></MemoryRouter></QueryClientProvider>);
    const settings = within(screen.getByRole('region', { name: 'Danh mục nổi bật' }));
    const select = await settings.findByRole('combobox', { name: /Ghim danh mục con/ });
    fireEvent.change(select, { target: { value: first.id } });
    fireEvent.change(select, { target: { value: second.id } });
    fireEvent.click(settings.getByRole('button', { name: 'Đưa danh mục 2 lên' }));
    fireEvent.click(settings.getByRole('button', { name: 'Lưu danh mục nổi bật' }));
    await settings.findByText('Đã lưu danh mục nổi bật.');
    expect((await featuredCategoryService.list()).slice(0, 2).map((item) => item.id)).toEqual([second.id, first.id]);
    await featuredCategoryService.save([]);
    client.clear();
  });

  it('homeCategoryService cung cấp danh sách danh mục trang chủ ban đầu', async () => {
    const list = await homeCategoryService.list();
    expect(list.length).toBeGreaterThan(0);
    expect(list[0]).toHaveProperty('title');
    expect(list[0]).toHaveProperty('selectionMode');
  });

  it('AdminHomeCategories hiển thị danh sách cấu hình và nút thêm mới', async () => {
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false, gcTime: 0 } },
    });

    render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter>
          <AdminHomeCategories />
        </MemoryRouter>
      </QueryClientProvider>
    );

    await waitFor(() => {
      expect(
        screen.getByRole('heading', { name: /Quản lý danh mục hiển thị Trang chủ/i })
      ).toBeInTheDocument();
      expect(
        screen.getByRole('button', { name: /Thêm danh mục trang chủ/i })
      ).toBeInTheDocument();
    });
  });

  it('HomePage giữ nguyên DANH MỤC NỔI BẬT, HÀNG MỚI VỀ và hiển thị các khối danh mục trang chủ', async () => {
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false, gcTime: 0 } },
    });

    render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter>
          <HomePage />
        </MemoryRouter>
      </QueryClientProvider>
    );

    await waitFor(() => {
      // Giữ nguyên các phần cũ
      expect(screen.getByText('DANH MỤC NỔI BẬT')).toBeInTheDocument();
      expect(screen.getByText('HÀNG MỚI VỀ')).toBeInTheDocument();
      // Khối danh mục động từ homeCategories
      expect(screen.getByText('BỘ SƯU TẬP ÁO POLO')).toBeInTheDocument();
    });
  });

  it('hỗ trợ lưu và hiển thị cấu hình ở chế độ chọn sản phẩm cụ thể (CUSTOM)', async () => {
    const customShowcase = await homeCategoryService.save({
      title: 'DANH MỤC TUYỂN CHỌN ĐẶC BIỆT',
      categoryId: 'cat-atino-ao-polo',
      selectionMode: 'CUSTOM',
      productIds: ['p37937196', 'p37937106'],
      displayLimit: 4,
      sortOrder: 5,
      isActive: true,
    });
    expect(customShowcase.selectionMode).toBe('CUSTOM');
    expect(customShowcase.productIds).toContain('p37937196');
  });
});
