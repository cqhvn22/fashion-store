import { Palette, X, Check } from 'lucide-react';
import { useRef } from 'react';
import { THEMES, THEME_KEYS } from '../../utils/season';
import { useActiveSeason } from './seasonHooks';
import { appearanceFor } from './appearance';
import { useAppearancePreference, type Preference } from './preferences';

export function AppearancePicker() {
  const dialog = useRef<HTMLDialogElement>(null);
  const { settings, appearance } = useActiveSeason();

  const { choice, motion, change } = useAppearancePreference();
  const enabled = THEME_KEYS.filter(k => settings.seasons[k].enabled);
  const choices: Preference[] = ['store', 'off', ...enabled];
  const selected = choices.includes(choice) ? choice : 'store';
  const locked = appearance?.effects === false;
  return (
    <>
      <button type="button" aria-haspopup="dialog" aria-label="Giao diện" title="Giao diện"
        onClick={() => dialog.current?.showModal()}
        className="appearance-trigger">
        <Palette size={15} /><span>Giao diện</span>
      </button>
      <dialog ref={dialog} aria-labelledby="preferences-title"
        className="appearance-picker m-auto w-[min(416px,92vw)] max-h-[88dvh] overflow-y-auto rounded-2xl bg-white p-5 shadow-2xl backdrop:bg-black/45 text-ink text-left tracking-normal"
        onClick={e => { if (e.target === e.currentTarget) e.currentTarget.close(); }}>
        <div className="flex items-center justify-between mb-1">
          <h2 id="preferences-title" className="text-lg font-bold">Giao diện cửa hàng</h2>
          <button type="button" aria-label="Đóng giao diện" className="p-2" onClick={() => dialog.current?.close()}><X size={18} /></button>
        </div>
        <p className="text-xs font-normal mb-4">Lựa chọn được lưu trên trình duyệt này.</p>
        <div className="grid grid-cols-2 gap-2">
          {choices.map(k => {
            const theme = k === 'store' || k === 'off' ? null : THEMES[k];
            const config = theme && appearanceFor(theme.key, settings.seasons[theme.key].appearance);
            return (
              <button key={k} type="button" aria-pressed={selected === k}
                className="inline-flex items-center gap-2 p-2.5 text-xs font-semibold rounded-lg border border-slate-200 hover:border-ink aria-pressed:border-brand aria-pressed:bg-brand-light"
                onClick={() => change(k, motion)}>
                {config && <span className="size-4 rounded-full shrink-0" style={{ background: `linear-gradient(135deg, ${config.ink} 50%, ${config.accent} 50%)` }} />}
                {theme?.name ?? (k === 'store' ? 'Theo cửa hàng' : 'Bản gốc')}
                {selected === k && <Check size={14} className="ml-auto text-brand" />}
              </button>
            );
          })}
        </div>
        <label className="flex justify-between items-center py-4 mt-4 border-t text-sm font-semibold">
          Hiệu ứng động
          <input type="checkbox" className="accent-brand size-4" checked={motion && !locked}
            disabled={locked} onChange={e => change(selected, e.target.checked)} />
        </label>
        {locked && <p className="text-xs mb-3">Cửa hàng đã tắt hiệu ứng của chủ đề này.</p>}
        <button type="button" className="btn-primary w-full" onClick={() => dialog.current?.close()}>Xong</button>
      </dialog>
    </>
  );
}
