import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ProductSearchBox } from '../components/ProductSearchBox';
import { productService } from '../services/catalog';
import { rankSearchProducts } from '../utils/productSearch';
import { atinoCategories, atinoProducts } from '../data/atinoCatalog';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('Tìm kiếm sản phẩm', () => {
  it('hỗ trợ tiếng Việt không dấu, tên gọi tương đương, lỗi gõ và SKU', () => {
    const search = (q: string) => rankSearchProducts(atinoProducts, atinoCategories, q);
    expect(search('ao thun').length).toBeGreaterThan(0);
    expect(search('ao thun').map((product) => product.id)).toEqual(
      search('Áo phông').map((product) => product.id),
    );
    expect(search('ao poloo')[0]?.name).toMatch(/polo/i);
    const product = atinoProducts[0];
    expect(search(product.variants[0].sku.toLowerCase())[0]?.id).toBe(product.id);
    expect(search('polo 123456789')).toEqual([]);
  });

  it('gợi ý sản phẩm khi gõ và mở đúng trang bằng bàn phím', async () => {
    const item = atinoProducts[0];
    const suggest = vi.spyOn(productService, 'suggestions').mockResolvedValue([{
      id: item.id, name: item.name, slug: item.slug, imageUrl: item.images[0].url, minPrice: item.minPrice,
    }]);
    function Path() {
      return <output>{useLocation().pathname}</output>;
    }
    render(
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter>
          <ProductSearchBox mobile={false} transparent={false} onNavigate={() => {}} />
          <Path />
        </MemoryRouter>
      </QueryClientProvider>,
    );

    const input = screen.getByRole('combobox', { name: 'Tìm kiếm sản phẩm' });
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: 'ao po' } });
    const suggestion = await screen.findByRole('option', { name: new RegExp(item.name, 'i') });
    expect(suggest).toHaveBeenCalledWith('ao po', expect.any(AbortSignal));
    fireEvent.keyDown(input, { key: 'ArrowDown' });
    expect(suggestion).toHaveAttribute('aria-selected', 'true');
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(screen.getByText(`/products/${item.slug}`)).toBeInTheDocument();
  });
});
