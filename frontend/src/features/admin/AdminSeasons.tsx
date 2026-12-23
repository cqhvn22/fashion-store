import { ThemeDesign } from './ThemeDesign';
import { appearanceFor, contrastWarning } from '../season/appearance';
import { RotateCcw } from 'lucide-react';
import { useState } from 'react';
import { PageHeading } from '../../components/common';
import { SEASON_ICONS, WeatherChip } from '../season/SeasonComponents';
import { useActiveSeason } from '../season/seasonHooks';
import { useQueryClient } from '@tanstack/react-query';
import { originalTheme, saveTheme, themeKey, useStoreTheme } from '../../services/storeTheme';
import type { SeasonSettings, ThemeSetting } from '../../utils/season';
import {
  HOLIDAY_KEYS,
  SEASON_KEYS,
  THEME_KEYS,
  THEMES,
  isThemeKey,
  toMd,
  type SeasonMode,
  type ThemeKey,
} from '../../utils/season';

const REASON_TEXT = {
  holiday: 'đang trong dịp lễ',
  calendar: 'theo tháng hiện tại',
  weather: 'theo nhiệt độ thật ở Hà Nội',
  forced: 'do quản trị chọn cố định',
  off: 'đang tắt giao diện theo mùa',
  disabled: 'mùa này đang bị tắt',
} as const;

/** Hai ô ngày và tháng cho một mốc "MM-DD"; chỉ ghi lại khi ngày hợp lệ. */
function DayMonthInput({ label, value, onValid }: { label: string; value?: string; onValid: (md: string) => void }) {
  const [month, day] = (value ?? '01-01').split('-').map(Number);
  const [draft, setDraft] = useState({ day: String(day), month: String(month) });
  const parsed = toMd(Number(draft.day), Number(draft.month));
  const change = (patch: Partial<typeof draft>) => {
    const next = { ...draft, ...patch };
    setDraft(next);
    const md = toMd(Number(next.day), Number(next.month));
    if (md) onValid(md);
  };
  return (
    <fieldset className="text-sm">
      <legend className="mb-1 font-semibold">{label}</legend>
      <div className="flex items-center gap-2">
        <input aria-label={`${label}: ngày`} className="w-16 border border-[#ddd] px-2 py-1" type="number" min={1} max={31} value={draft.day} onChange={(event) => change({ day: event.target.value })} />
        <span>/</span>
        <input aria-label={`${label}: tháng`} className="w-16 border border-[#ddd] px-2 py-1" type="number" min={1} max={12} value={draft.month} onChange={(event) => change({ month: event.target.value })} />
      </div>
      {!parsed && <p data-invalid-date role="alert" className="mt-1 text-xs text-red-600">Ngày không hợp lệ, ví dụ 15/12.</p>}
    </fieldset>
  );
}

/** Trang quản trị /admin/seasons: bật tắt, ép giao diện, sửa lời chào, chỉnh ngày dịp lễ, xem số sản phẩm. */
export function AdminSeasons() {
  const published = useStoreTheme();
  if (published.isPending) return <p>Đang tải giao diện…</p>;
  if (published.isError) return <button onClick={() => void published.refetch()}>Không tải được giao diện. Thử lại</button>;
  return <ThemeEditor initial={published.data} />;
}

function ThemeEditor({ initial }: { initial: SeasonSettings }) {
  const client = useQueryClient();
  const [draft, setDraft] = useState<SeasonSettings | null>(null);
  const settings = draft ?? initial;
  const [status, setStatus] = useState('');
  const [resetId, resetDates] = useState(0);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const { active, weather } = useActiveSeason(settings);
  const edit = (next: SeasonSettings) => { setStatus(''); setDraft(next); };
  const setMode = (mode: SeasonMode) => {
    const key = mode.slice(6);
    if (isThemeKey(key)) edit({ ...settings, mode, seasons: { ...settings.seasons,
      [key]: { ...settings.seasons[key], enabled: true } } });
    else edit({ ...settings, mode });
  };
  const setUseWeather = (useWeather: boolean) => edit({ ...settings, useWeather });
  const updateSeason = (key: ThemeKey, changes: Partial<ThemeSetting>) => edit({
    ...settings, seasons: { ...settings.seasons, [key]: { ...settings.seasons[key], ...changes } },
  });
  const publish = async () => {
    setSaving(true);
    try {
      await saveTheme(settings);
      await client.cancelQueries({ queryKey: themeKey });
      client.setQueryData(themeKey, settings);
      setDraft(null);
      setStatus('Đã lưu giao diện. Mở trang chủ để xem thay đổi.');
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'Không lưu được giao diện.');
    } finally { setSaving(false); }
  };

  const card = (key: ThemeKey) => {
    const info = THEMES[key];
    const Icon = SEASON_ICONS[key];
    const cfg = settings.seasons[key];
    return (
      <section key={key} className="border border-[#e5e5e5] bg-white p-5 space-y-3" data-testid={`admin-season-${key}`}>
        <div className="flex items-center justify-between gap-3">
          <h3 className="flex items-center gap-2 text-sm font-black uppercase tracking-wider" style={{ color: info.accent }}>
            <Icon size={16} /> {info.name}{info.kind === 'season' ? ` · ${info.tempRange}` : ''}
          </h3>

        </div>
        <ThemeDesign id={key} config={cfg} onChange={appearance => updateSeason(key, { appearance })} onUploading={setUploading} />
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" disabled={settings.mode === `force:${key}`} checked={cfg.enabled} onChange={(event) => updateSeason(key, { enabled: event.target.checked })} />
          Bật giao diện này
        </label>
        {info.kind === 'holiday' && (
          <div className="flex flex-wrap gap-6">
            <DayMonthInput key={`start-${resetId}`} label="Từ ngày" value={cfg.startMd} onValid={(md) => updateSeason(key, { startMd: md })} />
            <DayMonthInput key={`end-${resetId}`} label="Đến ngày" value={cfg.endMd} onValid={(md) => updateSeason(key, { endMd: md })} />
          </div>
        )}
        {info.note && <p className="text-xs text-[#767676]">{info.note}</p>}
        <label className="block text-sm">
          <span className="mb-1 block font-semibold">Tiêu đề</span>
          <input className="w-full border border-[#ddd] px-3 py-2" value={cfg.headline} maxLength={80} onChange={(event) => updateSeason(key, { headline: event.target.value })} />
        </label>
        <label className="block text-sm">
          <span className="mb-1 block font-semibold">Lời chào</span>
          <textarea className="w-full border border-[#ddd] px-3 py-2" rows={3} value={cfg.message} maxLength={240} onChange={(event) => updateSeason(key, { message: event.target.value })} />
        </label>
      </section>
    );
  };

  return (
    <form className="theme-editor space-y-6" onSubmit={event => {
      event.preventDefault();
      if (event.currentTarget.querySelector('[data-invalid-date]')) {
        setStatus('Kiểm tra ngày bắt đầu và ngày kết thúc.'); return;
      }
      for (const key of THEME_KEYS) {
        const warning = contrastWarning(appearanceFor(key, settings.seasons[key].appearance));
        if (warning) { setStatus(THEMES[key].name + ' · ' + warning); return; }
      }
      if (!saving && !uploading) void publish();
    }}>
      <fieldset disabled={saving || uploading} className="space-y-6 min-w-0">
      <PageHeading
        eyebrow="Giao diện"
        title="Giao diện theo mùa và dịp lễ"
        description="Chọn chủ đề, chỉnh màu, ảnh bìa, hiệu ứng và lịch áp dụng. Nhấn Lưu giao diện để áp dụng cho toàn cửa hàng."
        action={
          <button type="button" onClick={() => { resetDates(n => n + 1); edit(originalTheme()); }} className="inline-flex items-center gap-2 border border-[#ddd] bg-white px-4 py-2 text-xs font-bold uppercase tracking-wider hover:bg-[#f5f5f5]">
            <RotateCcw size={14} /> Đặt lại mặc định
          </button>
        }
      />

      <section className="border border-[#e5e5e5] bg-white p-5" aria-label="Giao diện đang áp dụng">
        <h3 className="text-sm font-black uppercase tracking-wider">{draft ? 'Xem trước lựa chọn' : 'Đang áp dụng'}</h3>
        <p className="mt-2 text-sm" data-testid="admin-season-current">
          {active.season ? (
            <><strong style={{ color: active.season.accent }}>{active.season.name}</strong> ({REASON_TEXT[active.reason]}).</>
          ) : (
            <>Không có giao diện nào được áp dụng ({REASON_TEXT[active.reason]}).</>
          )}
        </p>
        <div className="mt-3"><WeatherChip weather={weather} /></div>
        {settings.useWeather && settings.mode === 'auto' && !weather && (
          <p className="mt-2 text-xs text-[#767676]">Chưa lấy được thời tiết, tạm dùng mùa theo tháng.</p>
        )}
      </section>

      <section className="border border-[#e5e5e5] bg-white p-5 space-y-4">
        <h3 className="text-sm font-black uppercase tracking-wider">Cách chọn giao diện</h3>
        <label className="block text-sm">
          <span className="mb-1 block font-semibold">Chế độ</span>
          <select
            className="w-full max-w-sm border border-[#ddd] px-3 py-2"
            aria-label="Chế độ"
            value={settings.mode}
            onChange={(event) => setMode(event.target.value as SeasonMode)}
          >
            <option value="auto">Tự động (dịp lễ, rồi tháng và thời tiết)</option>
            <option value="off">FashionHub mặc định</option>
            {[...SEASON_KEYS, ...HOLIDAY_KEYS].map((key) => (
              <option key={key} value={`force:${key}`}>Luôn dùng: {THEMES[key].name}</option>
            ))}
          </select>
        </label>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={settings.useWeather} disabled={settings.mode !== 'auto'} onChange={(event) => setUseWeather(event.target.checked)} />
          Dùng nhiệt độ thật ở Hà Nội (Open-Meteo) để gợi ý mùa
        </label>
        {isThemeKey(settings.mode.slice(6)) && <p className="text-xs text-[#767676]">Đã chọn cố định, khách sẽ thấy giao diện này bất kể ngày và thời tiết.</p>}
      </section>

      <h3 className="text-sm font-black uppercase tracking-wider">Bốn mùa</h3>
      <div className="grid gap-4 lg:grid-cols-2">{SEASON_KEYS.map(card)}</div>
      <h3 className="text-sm font-black uppercase tracking-wider">Dịp lễ (ưu tiên hơn mùa trong khoảng ngày đã chọn)</h3>
      <div className="grid gap-4 lg:grid-cols-2">{HOLIDAY_KEYS.map(card)}</div>
      </fieldset>
      <div className="sticky bottom-0 z-10 bg-white border-t flex flex-wrap gap-2 sm:gap-3 justify-end items-center p-2 sm:p-4">
        <span role="status" className="text-sm mr-auto w-full sm:w-auto empty:hidden">{status || (draft ? 'Có thay đổi chưa lưu' : '')}</span>
        <button type="button" className="btn-outline" disabled={!draft || saving || uploading} onClick={() => { resetDates(n => n + 1); setDraft(null); setStatus(''); }}>Hủy</button>
        <button type="submit" className="btn-primary" disabled={!draft || saving || uploading}>{saving ? 'Đang lưu…' : 'Lưu giao diện'}</button>
      </div>
    </form>
  );
}
