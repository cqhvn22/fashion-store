import type { CSSProperties } from 'react';
import type { ThemeKey } from '../../utils/season';

export interface Appearance {
  brand: string;
  ink: string;
  accent: string;
  page: string;
  radius: number;
  font: 'sans' | 'serif';
  effects: boolean;
  intro: boolean;
  cover?: string;
}

const palettes: Record<ThemeKey, Omit<Appearance, 'effects' | 'intro'>> = {
  'xuan': { brand: '#b4205b', ink: '#5e1d40', accent: '#fbcfe8', page: '#fff4f8', radius: 22, font: 'sans' },
  'ha': { brand: '#b13e06', ink: '#672d10', accent: '#fde68a', page: '#fffbea', radius: 10, font: 'sans' },
  'thu': { brand: '#9d4209', ink: '#562b13', accent: '#fcd34d', page: '#fdf4e7', radius: 8, font: 'serif' },
  'dong': { brand: '#1d4ebc', ink: '#183263', accent: '#bfdbfe', page: '#eef5fc', radius: 6, font: 'sans' },
  'bien': { brand: '#036794', ink: '#073e59', accent: '#fde68a', page: '#effaff', radius: 24, font: 'sans' },
  'tet': { brand: '#b71017', ink: '#6c1310', accent: '#ffd34d', page: '#fff4e3', radius: 6, font: 'serif' },
  'noel': { brand: '#b11c28', ink: '#11462e', accent: '#fde68a', page: '#fff5f3', radius: 8, font: 'serif' },
  'trung-thu': { brand: '#9d4907', ink: '#1d306b', accent: '#fde68a', page: '#fff8e6', radius: 20, font: 'serif' },
  'halloween': { brand: '#b33e05', ink: '#311c59', accent: '#fdba74', page: '#f1ecf9', radius: 5, font: 'sans' },
};

export function appearanceFor(key: ThemeKey, saved?: Partial<Appearance> | null): Appearance {
  const defaults = palettes[key];
  return {
    brand: saved?.brand ?? defaults.brand,
    ink: saved?.ink ?? defaults.ink,
    accent: saved?.accent ?? defaults.accent,
    page: saved?.page ?? defaults.page,
    radius: saved?.radius ?? defaults.radius,
    font: saved?.font ?? defaults.font,
    effects: saved?.effects ?? true,
    intro: saved?.intro ?? true,
    cover: saved?.cover ?? undefined,
  };
}

function channels(hex: string) {
  return [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
}

function contrast(a: string, b: string) {
  function light(hex: string) {
    const [r, g, b] = channels(hex).map(channel => {
      const c = channel / 255;
      return c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4;
    });
    return .2126 * r + .7152 * g + .0722 * b;
  }
  const x = light(a), y = light(b);
  return (Math.max(x, y) + .05) / (Math.min(x, y) + .05);
}

export function contrastWarning(a: Appearance) {
  if (contrast(a.ink, a.page) < 4.5 || contrast(a.ink, '#ffffff') < 4.5) return 'Chọn chữ đậm hơn trên nền sáng.';
  if (contrast(a.brand, a.page) < 4.5 || contrast(a.brand, '#ffffff') < 4.5) return 'Chọn màu nút đậm hơn để dễ đọc chữ trắng và giá bán.';
  if (contrast(a.ink, a.accent) < 4.5) return 'Chọn màu nhấn sáng hơn để làm nổi bật chữ.';
  return '';
}

export function themeStyle(key: ThemeKey, a: Appearance): CSSProperties {
  const base = palettes[key];
  const custom = a.brand !== base.brand;
  return {
    '--fh-brand': channels(a.brand).join(' '),
    '--fh-ink': channels(a.ink).join(' '),
    '--ss-main': custom ? a.brand : undefined,
    '--ss-dark': a.ink !== base.ink ? a.ink : undefined,
    '--ss-accent': a.accent,
    '--ss-page': a.page,
    '--control-radius': a.radius + 'px',
    '--card-radius': a.radius !== base.radius ? Math.min(a.radius, 16) + 'px' : undefined,
    '--tint': custom ? 'color-mix(in srgb, var(--action) 10%, white)' : undefined,
  } as CSSProperties;
}
