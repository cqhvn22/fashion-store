import { useQuery } from '@tanstack/react-query';
import { httpClient, useDbCatalog } from './httpClient';
import { readLocal, writeLocal } from './storage';

export type MessengerSettings = { enabled: boolean; page: string };
export const messengerKey = ['store-messenger'] as const;
const localKey = 'fashionhub_messenger';

export function pageFromInput(raw: string): string {
  const input = raw.trim();
  const valid = (value: string) => /^[a-z0-9][a-z0-9.]{3,98}[a-z0-9]$/i.test(value) ? value : '';
  if (!input.includes('/')) return valid(input.replace(/^@/, ''));
  try {
    const url = new URL(/^https?:\/\//i.test(input) ? input : 'https://' + input);
    if (url.username || url.password || url.port) return '';
    const path = url.pathname.slice(1).replace(/\/$/, '');
    if (url.hostname === 'm.me') return valid(path);
    if (!['www.facebook.com', 'facebook.com', 'm.facebook.com'].includes(url.hostname)) return '';
    if (path === 'profile.php') return valid(url.searchParams.get('id') ?? '');
    return valid(path);
  } catch { return ''; }
}

export function useMessengerSettings(poll = false) {
  return useQuery({
    queryKey: messengerKey,
    queryFn: async (): Promise<MessengerSettings> => {
      if (!useDbCatalog) return readLocal(localKey, { enabled: false, page: '' });
      const { data } = await httpClient.get<{ data: MessengerSettings }>('/store-theme/messenger');
      return data.data;
    },
    staleTime: 30_000,
    refetchInterval: poll ? 60_000 : false,
    retry: 1,
  });
}

export async function saveMessenger(settings: MessengerSettings) {
  if (useDbCatalog) await httpClient.put('/admin/store-theme/messenger', settings);
  else writeLocal(localKey, settings);
}
