import type { Category, Product } from '../types/models';

function fold(text: string) {
  return text.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd').replace(/[^a-z0-9]+/g, ' ').trim()
    .replace(/\b(?:ao thun|t shirt)\b/g, 'ao phong');
}

function trigrams(word: string) {
  const padded = `  ${word} `;
  return new Set(Array.from({ length: padded.length - 2 }, (_, index) => padded.slice(index, index + 3)));
}

function isNearMatch(token: string, word: string) {
  const left = trigrams(token);
  const right = trigrams(word);
  const matches = [...left].filter((part) => right.has(part)).length;
  return matches / (left.size + right.size - matches) >= 0.55;
}

export function rankSearchProducts(products: Product[], categories: Category[], query: string) {
  const phrase = fold(query);
  if (!phrase) return [];
  const tokens = phrase.split(' ');
  const categoryById = new Map(categories.map((category) => [category.id, category]));
  const result: { product: Product; score: number }[] = [];
  for (const product of products) {
    const visited = new Set<string>();
    let category = categoryById.get(product.categoryId);
    const categoryName = category?.name;
    while (category?.isActive !== false && category?.parentId && !visited.has(category.id)) {
      visited.add(category.id);
      category = categoryById.get(category.parentId);
    }
    if (category?.isActive === false) continue;

    const title = fold(product.name);
    const titleWords = title.split(' ');
    const variants = product.variants.filter((variant) => variant.isActive !== false);
    const keywords = fold([title, product.slug, product.brand, categoryName,
      ...variants.flatMap((variant) => [variant.sku, variant.color, variant.size])].join(' '));
    const hasPrefix = (text: string, token: string) => ` ${text}`.includes(` ${token}`);
    const inKeywords = (token: string) => hasPrefix(keywords, token);
    let score = 0;
    if (title === phrase || variants.some((variant) => fold(variant.sku) === phrase)) score = 5;
    else if (hasPrefix(title, phrase)) score = 4;
    else if (tokens.every((token) => hasPrefix(title, token))) score = 3;
    else if (tokens.every(inKeywords)) score = 2;
    else if (tokens.every((token) => inKeywords(token)
      || (/^[a-z]{5,}$/.test(token) && titleWords.some((word) => isNearMatch(token, word))))) score = 1;
    if (score > 0) result.push({ product, score });
  }
  return result.sort((a, b) => b.score - a.score
    || b.product.createdAt.localeCompare(a.product.createdAt)
    || a.product.id.localeCompare(b.product.id)).map(({ product }) => product);
}
