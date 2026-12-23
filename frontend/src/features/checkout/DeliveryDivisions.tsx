import { Check, ChevronDown } from 'lucide-react';
import { useId, useState } from 'react';
import divisions from '../../data/vietnamDivisions.json';

function fold(value: string) {
  return value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/đ/g, 'd').trim();
}

type DivisionProps = {
  name: 'province' | 'ward';
  label: string;
  placeholder: string;
  value: string;
  options: readonly { code: string | number; name: string }[];
  onChange: (value: string) => void;
  error?: string;
  disabled?: boolean;
};

function DivisionSelect({ name, label, placeholder, value, options, onChange, error, disabled }: DivisionProps) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState<string | null>(null);
  const [active, setActive] = useState(0);
  const search = fold(query ?? '');
  const matches = search ? options.filter(item => fold(item.name).includes(search)) : options;
  const close = () => { setOpen(false); setQuery(null); setActive(0); };
  const choose = (next: string) => {
    if (value !== next) onChange(next);
    close();
  };
  const highlight = (index: number) => {
    setActive(index);
    document.getElementById(id + '-' + index)?.scrollIntoView?.({ block: 'nearest' });
  };

  return (
    <div className="delivery-field">
      <label htmlFor={id}>{label} <span aria-hidden="true">*</span></label>
      <div className="division-select">
        <input id={id} name={name} className="field" role="combobox" autoComplete="off"
          aria-autocomplete="list" aria-required="true" aria-expanded={open}
          aria-controls={open ? id + '-list' : undefined}
          aria-activedescendant={open && matches[active] ? id + '-' + active : undefined}
          aria-invalid={!!error} aria-describedby={error ? id + '-error' : undefined}
          value={query ?? value} disabled={disabled} placeholder={placeholder}
          onFocus={e => { setOpen(true); e.currentTarget.select(); }}
          onClick={e => { if (query === null) e.currentTarget.select(); setOpen(true); }}
          onBlur={close}
          onChange={e => {
            setQuery(e.target.value);
            setOpen(true);
            setActive(0);
            if (value) onChange('');
          }}
          onKeyDown={e => {
            if (e.nativeEvent.isComposing) return;
            if (e.key === 'Escape' && open) {
              e.preventDefault();
              close();
            } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
              e.preventDefault();
              setOpen(true);
              if (matches.length) highlight(open
                ? (active + (e.key === 'ArrowDown' ? 1 : -1) + matches.length) % matches.length : 0);
            } else if (e.key === 'Enter' && open) {
              e.preventDefault();
              if (matches[active]) choose(matches[active].name);
            }
          }} />
        <ChevronDown size={17} strokeWidth={1.5} aria-hidden="true" />
        {open && (
          <ul id={id + '-list'} role="listbox" aria-label={label}>
            {matches.map((item, index) => (
              <li key={item.code} id={id + '-' + index} role="option" aria-selected={value === item.name}
                data-active={index === active} onMouseDown={e => e.preventDefault()}
                onClick={() => choose(item.name)}>
                {item.name} {value === item.name && <Check size={16} aria-hidden="true" />}
              </li>
            ))}
            {!matches.length && <li role="presentation">Không tìm thấy kết quả</li>}
          </ul>
        )}
      </div>
      {error && <span id={id + '-error'} className="field-error">{error}</span>}
    </div>
  );
}

type Props = {
  province: string;
  ward: string;
  onProvinceChange: (value: string) => void;
  onWardChange: (value: string) => void;
  provinceError?: string;
  wardError?: string;
};

export function DeliveryDivisions({ province, ward, onProvinceChange, onWardChange, provinceError, wardError }: Props) {
  const selected = divisions.find(item => item.name === province);
  return <>
    <DivisionSelect name="province" label="Tỉnh / Thành phố" placeholder="Tìm tỉnh, thành phố"
      options={divisions} value={province} onChange={onProvinceChange} error={provinceError} />
    <DivisionSelect key={province} name="ward" label="Phường / Xã / Đặc khu"
      placeholder={selected ? 'Tìm phường, xã, đặc khu' : 'Chọn tỉnh hoặc thành phố trước'}
      options={selected?.wards ?? []} value={ward} disabled={!selected} onChange={onWardChange} error={wardError} />
  </>;
}
