import type { Category } from '../types/models';

// The admin API includes disabled branches. Match the public catalog's visibility rules.
export function visibleCategories(categories: Category[]) {
  const byId = new Map(categories.map(item => [item.id, item]));
  return categories.filter(item => {
    let current: Category | undefined = item;
    const seen = new Set<string>();
    while (current?.isActive && !seen.has(current.id)) {
      if (!current.parentId) return true;
      seen.add(current.id);
      current = byId.get(current.parentId);
    }
    return false;
  });
}

export function automaticMenu(visible: Category[]) {
  const roots = visible.filter(item => !item.parentId);
  const women = roots.find(item => item.name.toLocaleLowerCase('vi').includes('nữ'));
  const men = roots.find(item => item.name.toLocaleLowerCase('vi').includes('nam'));
  const ordered = [women, men, ...roots].filter((item): item is Category => !!item);
  return [...new Set(ordered)];
}

export function headerMenu(categories: Category[]) {
  const visible = visibleCategories(categories);
  if (!categories.some(item => item.menuPosition != null)) return automaticMenu(visible);
  return visible.filter(item => (item.menuPosition ?? 0) > 0)
    .sort((a, b) => Number(a.menuPosition) - Number(b.menuPosition));
}
