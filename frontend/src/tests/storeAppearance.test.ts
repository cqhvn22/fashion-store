import { afterEach, describe, expect, it, vi } from 'vitest';
import type { SyntheticEvent } from 'react';
import { appearanceFor, contrastWarning, themeStyle } from '../features/season/appearance';
import { preferredMode } from '../features/season/preferences';
import { THEME_KEYS, defaultSeasonSettings } from '../utils/season';
import { showOriginalOrPlaceholder } from '../utils/images';

describe('Storefront appearance', () => {
  it.each(THEME_KEYS)('has readable defaults for %s', key => {
    expect(contrastWarning(appearanceFor(key))).toBe('');
  });

  it('uses a partial saved palette without changing the original', () => {
    const a = appearanceFor('thu', { brand: '#199977', radius: 0, effects: false });
    expect(themeStyle('thu', a)).toMatchObject({ '--fh-brand': '25 153 119', '--control-radius': '0px' });
    expect(a.effects).toBe(false);
    expect(appearanceFor('thu').effects).toBe(true);
    expect(contrastWarning({ ...a, brand: '#ffffff' })).toBeTruthy();
  });

  it('respects disabled themes and preserves the store selection', () => {
    const settings = defaultSeasonSettings();
    expect(preferredMode(settings, 'thu')).toBe('force:thu');
    expect(preferredMode(settings, 'off')).toBe('off');
    settings.seasons.thu.enabled = false;
    expect(preferredMode(settings, 'thu')).toBe('auto');
    expect(preferredMode(settings, 'store')).toBe('auto');
    expect(settings.mode).toBe('auto');
  });
});

describe('Product image recovery', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    document.body.replaceChildren();
  });

  function failedImage() {
    vi.useFakeTimers();
    const pending: HTMLImageElement[] = [];
    vi.stubGlobal('Image', class {
      constructor() {
        const probe = document.createElement('img');
        pending.push(probe);
        return probe;
      }
    });
    const image = document.body.appendChild(document.createElement('img'));
    image.src = '/images/products/cards/a.jpg';
    const event = { currentTarget: image } as SyntheticEvent<HTMLImageElement>;
    showOriginalOrPlaceholder(event, '/images/products/a.jpg');
    showOriginalOrPlaceholder(event, '/images/products/a.jpg');
    vi.runAllTimers();
    return { image, pending };
  }

  it('recovers without a page reload', () => {
    const { image, pending } = failedImage();
    pending[0].dispatchEvent(new Event('load'));
    expect(image.src).toContain('/cards/a.jpg?retry=1');
  });

  it('never overwrites a newer variant', () => {
    const { image, pending } = failedImage();
    image.src = '/images/products/cards/b.jpg';
    pending[0].dispatchEvent(new Event('load'));
    expect(image.src).toContain('/cards/b.jpg');
  });

  it('caps attempts when all three local image sizes fail', () => {
    const { image, pending } = failedImage();
    for (let i = 0; i < 3; i++) {
      pending[i].dispatchEvent(new Event('error'));
      vi.runAllTimers();
    }
    expect(pending).toHaveLength(3);
    expect(image.src).toContain('product-placeholder.svg');
  });
});
