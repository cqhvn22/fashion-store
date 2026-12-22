import type { OrderStatus } from '../types/models';

export const formatCurrency = (value: number) =>
  new Intl.NumberFormat('vi-VN', {
    style: 'currency',
    currency: 'VND',
    maximumFractionDigits: 0,
  }).format(value);

export const formatPriceParts = (value: number): { amount: string; symbol: string } => ({
  amount: new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 0 }).format(value),
  symbol: '₫',
});

export const formatCompactCount = (value: number): string => {
  if (value >= 1000) {
    const k = value / 1000;
    return `${k >= 10 ? Math.round(k) : k.toFixed(1).replace(/\.0$/, '')}k`;
  }
  return String(value);
};

/**
 * Removes internal SKU/model codes from display titles (e.g. "L.3.3370", "30.1.1359", "30.2.QKK010", "2XL.3.8820")
 * without modifying database records or image URLs.
 */
export const cleanProductTitle = (name: string): string => {
  if (!name) return '';
  const cleaned = name
    .replace(/\s+\b(?:[A-Z0-9]{1,4}\.){1,3}[A-Z0-9]{2,8}\b/gi, '')
    .replace(/\s+[-–]\s*$/, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
  return cleaned || name;
};

/** Replaces legacy supplier brand mentions with the storefront brand name. */
export const cleanBrandText = (text?: string | null): string => {
  if (!text) return '';
  return text.replace(/\bATINO\b/gi, 'FASHION HUB');
};

export const formatDate = (value: string) =>
  new Intl.DateTimeFormat('vi-VN', { dateStyle: 'medium', timeStyle: 'short' }).format(
    new Date(value),
  );
export const orderStatusLabels: Record<OrderStatus, string> = {
  PENDING: 'Chờ xác nhận',
  CONFIRMED: 'Đã xác nhận',
  PROCESSING: 'Đang chuẩn bị',
  SHIPPING: 'Đang giao',
  DELIVERED: 'Đã giao',
  CANCELLED: 'Đã hủy',
};
export const formatOrderStatus = (value: OrderStatus) => orderStatusLabels[value];
export const cartSubtotal = (
  items: { unitPrice: number; quantity: number; selected?: boolean }[],
) =>
  items
    .filter((item) => item.selected !== false)
    .reduce((sum, item) => sum + item.unitPrice * item.quantity, 0);
