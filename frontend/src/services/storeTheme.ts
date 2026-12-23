import { useQuery } from '@tanstack/react-query';
import { httpClient, useDbCatalog } from './httpClient';
import { readLocal, writeLocal } from './storage';
import { defaultSeasonSettings, type SeasonSettings } from '../utils/season';

export const themeKey = ['store-theme'] as const;
export const originalTheme = (): SeasonSettings => ({
  ...defaultSeasonSettings(), mode: 'off', useWeather: false,
});
const fallback = originalTheme();
export function useStoreTheme(poll = false) {
  const query = useQuery({
    queryKey: themeKey,
    queryFn: async (): Promise<SeasonSettings> => {
      if (!useDbCatalog) return readLocal('fashionhub_theme', fallback);
      const { data } = await httpClient.get<{ data: SeasonSettings }>('/store-theme');
      return data.data.seasons ? data.data : fallback;
    },
    staleTime: 30_000,
    refetchInterval: poll ? 60_000 : false,
    refetchOnWindowFocus: true,
    retry: 1,
  });
  return { ...query, fallback };
}

export async function saveTheme(settings: SeasonSettings) {
  if (useDbCatalog) await httpClient.put('/admin/store-theme', settings);
  else writeLocal('fashionhub_theme', settings);
}
