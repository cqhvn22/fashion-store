import { useState } from 'react';
import { Paintbrush, RotateCcw } from 'lucide-react';
import { uploadImage } from '../../services/media';
import { THEMES, type ThemeKey, type ThemeSetting } from '../../utils/season';
import { appearanceFor, contrastWarning, themeStyle, type Appearance } from '../season/appearance';

const colors = { brand: 'Nút và giá', ink: 'Chữ và nút phụ', accent: 'Màu nhấn', page: 'Nền trang' } as const;

export function ThemeDesign({ id, config, onChange, onUploading }: {
  id: ThemeKey;
  config: ThemeSetting;
  onChange: (appearance: Appearance | null) => void;
  onUploading: (busy: boolean) => void;
}) {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const info = THEMES[id];
  const value = appearanceFor(id, config.appearance);
  const warning = contrastWarning(value);
  const patch = (change: Partial<Appearance>) => onChange({ ...value, ...change });
  const upload = async (file: File) => {
    setError('');
    setBusy(true);
    onUploading(true);
    try { patch({ cover: await uploadImage(file) }); }
    catch (e) { setError(e instanceof Error ? e.message : 'Không tải được ảnh bìa.'); }
    finally { setBusy(false); onUploading(false); }
  };

  return (
    <div className="space-y-3">
      <div className="shopfront overflow-hidden rounded-xl border" data-season={id} data-font={value.font}
        style={themeStyle(id, value)} aria-label={'Xem trước ' + info.name}>
        <div className="relative isolate flex aspect-[12/5] items-center">
          <img src={value.cover || info.cover} alt={'Ảnh bìa ' + info.name}
            className="absolute inset-0 -z-10 size-full object-cover object-top" loading="lazy" />
          <div className="absolute inset-0 -z-10 bg-gradient-to-r from-black/75 to-transparent" />
          <div className="w-3/4 break-words p-4 text-white">
            <span className="rounded-full px-2 py-1 text-xs font-bold" style={{ background: value.accent, color: value.ink }}>{info.name}</span>
            <p className="mt-3 text-lg font-bold leading-tight">{config.headline.trim() || info.headline}</p>
          </div>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 p-3">
          <div><p className="section-title text-sm">Giỏ hàng</p><strong className="text-sm text-brand">529.000 đ</strong></div>
          <span className="btn-primary px-4 py-2 text-xs">Thanh toán</span>
        </div>
      </div>
      <details className="rounded-lg border p-3 text-sm">
        <summary className="cursor-pointer font-semibold"><Paintbrush className="mx-1 inline" size={15} /> Chỉnh sửa giao diện</summary>
        <div className="mt-4 space-y-4">
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {(Object.keys(colors) as Array<keyof typeof colors>).map(k => (
              <label key={k} className="flex items-center gap-2 rounded border p-2">
                <input type="color" className="size-9 cursor-pointer bg-transparent" aria-label={colors[k]} value={value[k]}
                  onChange={e => patch({ [k]: e.target.value })} />
                <span>{colors[k]}<small className="block font-mono uppercase text-slate-500">{value[k]}</small></span>
              </label>
            ))}
          </div>
          {warning && <p role="alert" className="text-red-700">{warning}</p>}
          <label className="block">Phông tiêu đề
            <select className="field mt-1" value={value.font} onChange={e => patch({ font: e.target.value === 'serif' ? 'serif' : 'sans' })}>
              <option value="sans">Hiện đại · Inter</option>
              <option value="serif">Cổ điển · Cambria</option>
            </select>
          </label>
          <label className="block">Bo góc nút · {value.radius} px
            <input className="mt-1 block w-full" type="range" min="0" max="24" value={value.radius}
              onChange={e => patch({ radius: Number(e.target.value) })} />
          </label>
          <label className="flex items-center gap-2"><input type="checkbox" checked={value.effects} onChange={e => patch({ effects: e.target.checked })} /> Hiệu ứng động</label>
          <label className="flex items-center gap-2"><input type="checkbox" disabled={!value.effects} checked={value.effects && value.intro} onChange={e => patch({ intro: e.target.checked })} /> Màn chào đầu trang</label>
          <label className="block">Ảnh bìa · JPG, PNG, WebP tối đa 5 MB
            <input type="file" accept="image/jpeg,image/png,image/webp" className="field mt-1" onChange={e => {
              const file = e.target.files?.[0];
              e.target.value = '';
              if (file) void upload(file);
            }} />
          </label>
          {busy && <p role="status">Đang tải ảnh lên…</p>}
          {error && <p role="alert" className="text-red-700">{error}</p>}
          {value.cover && <button type="button" onClick={() => patch({ cover: undefined })} className="underline">Dùng ảnh bìa gốc</button>}
          <button type="button" className="flex items-center gap-2 text-sm font-semibold" onClick={() => { setError(''); onChange(null); }}>
            <RotateCcw size={14} /> Khôi phục mẫu {info.name}
          </button>
        </div>
      </details>
    </div>
  );
}
