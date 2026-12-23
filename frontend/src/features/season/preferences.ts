import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { isThemeKey, type SeasonMode, type SeasonSettings, type ThemeKey } from '../../utils/season';

export type Preference = 'store' | 'off' | ThemeKey;

interface Preferences {
  choice: Preference;
  motion: boolean;
  change: (choice: Preference, motion: boolean) => void;
}

export const useAppearancePreference = create<Preferences>()(persist(set => ({
  choice: 'store',
  motion: true,
  change: (choice, motion) => set({ choice, motion }),
}), { name: 'fashionhub_appearance' }));

export function preferredMode(settings: SeasonSettings, choice: Preference): SeasonMode {
  if (choice === 'off') return 'off';
  return isThemeKey(choice) && settings.seasons[choice].enabled ? `force:${choice}` : settings.mode;
}
