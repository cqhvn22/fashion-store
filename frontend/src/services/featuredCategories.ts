import { categoryService, getMockProducts } from './catalog';
import { httpClient, useDbCatalog } from './httpClient';
import { broadcastSync, readLocal, writeLocal } from './storage';
import type { Category } from '../types/models';

type FeaturedCategory = Pick<Category, 'id' | 'name' | 'slug' | 'imageUrl'> & { soldCount: number };
export const featuredCategoryLimit = 6;
export const featuredCategoriesKey = 'fashionhub_featured_categories';

export function visibleChildCategories(categories: Category[]) {
  const visible = new Set(categories.filter((item) => item.isActive && !item.parentId).map((item) => item.id));
  while (visible.size < categories.length) {
    const children = categories.filter((item) => item.isActive && item.parentId
      && visible.has(item.parentId) && !visible.has(item.id));
    if (!children.length) break;
    children.forEach((item) => visible.add(item.id));
  }
  return categories.filter((item) => item.parentId && visible.has(item.id));
}

export const featuredCategoryService = {
  async list(): Promise<FeaturedCategory[]> {
    if (useDbCatalog) {
      const { data } = await httpClient.get<{ data: FeaturedCategory[] }>('/categories/featured');
      return data.data;
    }
    const pinned = readLocal<string[]>(featuredCategoriesKey, []);
    const children = visibleChildCategories(await categoryService.list());
    const byId = new Map(children.map((item) => [item.id, {
      ...item, soldCount: 0, productCount: 0, fallbackImage: undefined as string | undefined,
    }]));
    const products = getMockProducts().filter((product) => product.status === 'ACTIVE')
      .sort((a, b) => b.soldCount - a.soldCount || b.createdAt.localeCompare(a.createdAt));
    for (const product of products) {
      for (let item = byId.get(product.categoryId); item; item = byId.get(item.parentId!)) {
        item.soldCount += product.soldCount;
        item.productCount += 1;
        item.fallbackImage ||= (product.images.find((image) => image.isPrimary) ?? product.images[0])?.url;
      }
    }
    const automatic = [...byId.values()].filter((item) => item.productCount > 0 && !pinned.includes(item.id))
      .sort((a, b) => b.soldCount - a.soldCount || a.name.localeCompare(b.name, 'vi'));
    return [...pinned.flatMap((id) => byId.get(id) ?? []), ...automatic].slice(0, featuredCategoryLimit)
      .map(({ id, name, slug, imageUrl, fallbackImage, soldCount }) =>
        ({ id, name, slug, imageUrl: imageUrl || fallbackImage, soldCount }));
  },
  async settings(): Promise<string[]> {
    if (!useDbCatalog) return readLocal<string[]>(featuredCategoriesKey, []);
    const { data } = await httpClient.get<{ data: string[] }>('/admin/categories/featured');
    return data.data;
  },
  async save(categoryIds: string[]) {
    if (!useDbCatalog) {
      writeLocal(featuredCategoriesKey, categoryIds);
      return;
    }
    await httpClient.put('/admin/categories/featured', { categoryIds });
    broadcastSync(featuredCategoriesKey);
  },
  async refresh() {
    if (useDbCatalog) await httpClient.post('/admin/categories/featured/refresh');
    broadcastSync(featuredCategoriesKey);
  },
};
