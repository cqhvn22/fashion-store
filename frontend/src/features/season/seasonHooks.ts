import { useQuery } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';
import { categoryService, productService } from '../../services/catalog';
import { fetchHanoiWeather } from '../../services/weather';
import { preferredMode, useAppearancePreference } from './preferences';
import { appearanceFor } from './appearance';
import { useStoreTheme } from '../../services/storeTheme';
import type { SeasonSettings } from '../../utils/season';
import { PRODUCT_STALE_MS, PUBLIC_METADATA_STALE_MS } from '../../services/cachePolicy';
import type { Product } from '../../types/models';
import {
  THEMES,
  daysLeftInWindow,
  groupProductsBySeason,
  resolveSeason,
  vietnamToday,
  type ResolvedSeason,
  type ThemeInfo,
} from '../../utils/season';

export function useWeather(enabled = true) {
  return useQuery({
    queryKey: ['weather-hanoi'],
    queryFn: () => fetchHanoiWeather(),
    enabled,
    staleTime: 15 * 60 * 1000,
    gcTime: 60 * 60 * 1000,
    retry: false,
    refetchOnWindowFocus: false,
  });
}

export interface ActiveSeason extends ResolvedSeason {
  /** Giao diện đang áp dụng: một mùa hoặc một dịp lễ */
  season: ThemeInfo | null;
  headline: string;
  message: string;
  /** Số ngày còn lại của dịp lễ (chỉ khi đang trong dịp lễ) */
  daysLeft: number | null;
}

/** Giao diện đang áp dụng: theo cài đặt của quản trị, dịp lễ, tháng hiện tại và nhiệt độ Hà Nội (nếu bật). */
export function useActiveSeason(draft?: SeasonSettings) {
  const published = useStoreTheme();
  const store = published.data ?? published.fallback;
  const { choice, motion } = useAppearancePreference();
  const settings = useMemo(() => draft ?? { ...store, mode: preferredMode(store, choice) }, [draft, store, choice]);
  const weatherQuery = useWeather(settings.mode === 'auto' && settings.useWeather);
  const weather = settings.mode === 'auto' && settings.useWeather ? weatherQuery.data ?? null : null;
  const [today, setToday] = useState(vietnamToday);
  useEffect(() => {
    if (settings.mode !== 'auto') return;
    const refresh = () => setToday(vietnamToday());
    const timer = window.setInterval(refresh, 60_000);
    window.addEventListener('focus', refresh);
    return () => { window.clearInterval(timer); window.removeEventListener('focus', refresh); };
  }, [settings.mode]);
  const resolved = useMemo(
    () => resolveSeason(settings, today.month, weather?.temperature ?? null, today.md),
    [settings, today.month, today.md, weather?.temperature],
  );
  const season = resolved.key ? THEMES[resolved.key] : null;
  const custom = resolved.key ? settings.seasons[resolved.key] : null;
  const endMd = custom?.endMd;
  const appearance = resolved.key ? appearanceFor(resolved.key, custom?.appearance) : null;
  const effects = (Boolean(draft) || motion) && appearance?.effects !== false;
  const active: ActiveSeason = {
    ...resolved,
    season: season && appearance?.cover ? { ...season, cover: appearance.cover } : season,
    headline: custom?.headline.trim() || season?.headline || '',
    message: custom?.message.trim() || season?.message || '',
    daysLeft: season?.kind === 'holiday' && resolved.reason === 'holiday' && endMd ? daysLeftInWindow(today, endMd) : null,
  };
  return { active, appearance, effects, weather, weatherLoading: weatherQuery.isLoading, settings };
}

/** Tải toàn bộ sản phẩm đang bán (tối đa 100 sản phẩm mỗi trang) rồi gom theo mùa phía trình duyệt. */
export function useSeasonProducts() {
  const { data: categories = [] } = useQuery({
    queryKey: ['categories'],
    queryFn: categoryService.list,
    staleTime: PUBLIC_METADATA_STALE_MS,
  });
  const query = useQuery({
    queryKey: ['season-products'],
    queryFn: async () => {
      const items: Product[] = [];
      for (let page = 1; page <= 20; page += 1) {
        const result = await productService.list({ page, limit: 100, sort: 'newest' });
        items.push(...result.content);
        if (result.last) break;
      }
      return items;
    },
    staleTime: Math.max(PRODUCT_STALE_MS, 300_000),
  });
  const groups = useMemo(
    () => groupProductsBySeason(query.data ?? [], new Map(categories.map((category) => [category.id, category.slug]))),
    [query.data, categories],
  );
  return { groups, isLoading: query.isLoading, isError: query.isError, total: query.data?.length ?? 0 };
}
