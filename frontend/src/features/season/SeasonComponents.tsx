import { ArrowRight, CloudSun, Flower2, Ghost, Gift, Leaf, MapPin, Moon, Snowflake, Sun, Thermometer, TreePine, Waves } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { EmptyState, PageHeading, ProductSkeleton } from '../../components/common';
import { ProductGrid } from '../../components/ProductCard';
import type { WeatherNow } from '../../services/weather';
import {
  SEASON_KEYS,
  THEMES,
  isSeasonKey,
  isThemeKey,
  sortSeasonProducts,
  type ThemeInfo,
  type SeasonKey,
  type ThemeKey,
} from '../../utils/season';
import { useActiveSeason, useSeasonProducts } from './seasonHooks';

export const SEASON_ICONS: Record<ThemeKey, typeof Sun> = {
  xuan: Flower2, ha: Sun, thu: Leaf, dong: Snowflake,
  noel: TreePine, tet: Gift, halloween: Ghost, 'trung-thu': Moon, bien: Waves,
};

export function WeatherChip({ weather }: { weather: WeatherNow | null }) {
  if (!weather) return null;
  return (
    <span className="inline-flex items-center gap-2 rounded-full bg-white/85 px-3 py-1 text-xs font-semibold text-ink shadow-sm">
      <MapPin size={13} /> Hà Nội
      <Thermometer size={13} /> {weather.temperature.toLocaleString('vi-VN')}°C
      <CloudSun size={13} /> {weather.label}
      {weather.humidity != null && <span className="text-[#767676]">· ẩm {weather.humidity}%</span>}
    </span>
  );
}

/** Băng chúc mừng ở đầu trang: màu theo mùa hoặc dịp lễ, có nút đi tới bộ sưu tập và nút ẩn (nhớ trong phiên). */
export function SeasonGreeting({ fallback }: { fallback: ReactNode }) {
  const { active } = useActiveSeason();
  const theme = active.season;
  const id = theme ? `season-bar:${theme.key}:${active.headline.length}` : '';
  const [hidden, setHidden] = useState(() => {
    try { return !!id && sessionStorage.getItem(id) === '1'; } catch { return false; }
  });
  if (!theme || hidden) return <>{fallback}</>;
  const Icon = SEASON_ICONS[theme.key];
  return (
    <div className="season-bar" role="region" aria-label={theme.name} data-testid="season-bar">
      <Icon size={14} className="sb-ic" aria-hidden="true" />
      <Link to={`/seasons/${theme.key}`} className="truncate hover:underline">{active.headline}</Link>
      <Link to={`/seasons/${theme.key}`} className="sb-go">Xem ngay</Link>
      <button
        type="button"
        className="sb-x"
        aria-label="Ẩn lời chào"
        onClick={() => { setHidden(true); try { sessionStorage.setItem(id, '1'); } catch { /* bỏ qua */ } }}
      >
        &times;
      </button>
    </div>
  );
}

/** Cụm thông tin sự kiện ở thanh trên: đếm ngược dịp lễ đang diễn ra và thời tiết Hà Nội. */
export function SeasonStatus() {
  const { active, weather } = useActiveSeason();
  const theme = active.season;
  if (!theme) return null;
  const Icon = SEASON_ICONS[theme.key];
  return (
    <div className="season-status" data-testid="season-status">
      <Link to={`/seasons/${theme.key}`} className="ss-chip ss-event">
        <Icon size={13} aria-hidden="true" />
        <span>{theme.kind === 'holiday' ? theme.name : `Mùa ${theme.name}`}</span>
        {active.daysLeft !== null && (
          <b>{active.daysLeft === 0 ? 'Ngày cuối' : `Còn ${active.daysLeft} ngày`}</b>
        )}
      </Link>
      {weather && (
        <span className="ss-chip ss-weather">
          <Thermometer size={13} aria-hidden="true" /> Hà Nội {Math.round(weather.temperature)}°C · {weather.label}
        </span>
      )}
    </div>
  );
}

/** Cùng bố cục và ảnh cho slide đầu trang và bộ sưu tập tương ứng. */
export function SeasonCover({ theme, headline, message, daysLeft, onExplore }: {
  theme: ThemeInfo;
  headline: string;
  message: string;
  daysLeft: number | null;
  onExplore?: React.MouseEventHandler<HTMLAnchorElement>;
}) {
  const Icon = SEASON_ICONS[theme.key];
  return (
    <section className={onExplore ? 'season-cover' : 'season-cover season-collection'}
      data-testid={onExplore ? 'season-hero' : 'season-page-cover'} data-theme-key={theme.key}>
      <img src={theme.cover} alt="" draggable={false} className="season-photo" />
      <div className="container-shell season-copy">
        <div className="season-kicker">
          <Icon size={16} aria-hidden="true" />
          {theme.kind === 'holiday' ? theme.name : 'Bộ sưu tập ' + theme.name}
          {daysLeft !== null && (
            <span data-testid="season-countdown">· {daysLeft === 0 ? 'Ngày cuối' : 'Còn ' + daysLeft + ' ngày'}</span>
          )}
        </div>
        <h1>{headline}</h1>
        <p>{message}</p>
        {onExplore && (
          <Link to={'/seasons/' + theme.key} className="season-explore" onClick={onExplore}>
            Khám phá bộ sưu tập <ArrowRight size={17} aria-hidden="true" />
          </Link>
        )}
      </div>
    </section>
  );
}

function SeasonTabs({ value, onChange, counts }: { value: SeasonKey; onChange: (key: SeasonKey) => void; counts: Record<SeasonKey, number> }) {
  return (
    <div className="season-tabs mb-6 flex flex-wrap gap-2" role="tablist" aria-label="Chọn mùa">
      {SEASON_KEYS.map((key) => {
        const Icon = SEASON_ICONS[key];
        const selected = key === value;
        return (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={selected}
            onClick={() => onChange(key)}
            className={`inline-flex items-center gap-2 border px-4 py-2 text-xs font-bold uppercase tracking-wider transition-colors ${selected ? 'text-white' : 'bg-white text-ink hover:bg-[#f5f5f5]'}`}
            style={selected ? { background: 'var(--action, #1c1c1c)', borderColor: 'var(--action, #1c1c1c)' } : undefined}
          >
            <Icon size={14} /> {THEMES[key].name}
            <span className={selected ? 'opacity-80' : 'text-[#767676]'}>({counts[key]})</span>
          </button>
        );
      })}
    </div>
  );
}

export function SeasonPage() {
  const { season: param } = useParams();
  const navigate = useNavigate();
  const { active, settings } = useActiveSeason();
  const { groups, isLoading, total } = useSeasonProducts();
  const themeKey: ThemeKey = isThemeKey(param) ? param : (active.key ?? 'ha');
  const info = THEMES[themeKey];
  const productSeason: SeasonKey = isSeasonKey(themeKey) ? themeKey : info.productSeason;
  const config = settings.seasons[themeKey];
  const all = sortSeasonProducts(groups[productSeason], productSeason);
  const [showAll, setShowAll] = useState(false);
  const products = showAll ? all : all.slice(0, 8);
  return (
    <div className="pb-16">
      <SeasonCover theme={config.appearance?.cover ? { ...info, cover: config.appearance.cover } : info} headline={config.headline.trim() || info.headline}
        message={config.message.trim() || info.message} daysLeft={themeKey === active.key ? active.daysLeft : null} />
      <div className="container-shell pt-8">
        <PageHeading
          eyebrow="Thời trang theo mùa"
          title={info.kind === 'holiday' ? info.name : `Mùa ${info.name.toLowerCase()}`}
          description={isLoading ? 'Đang tải sản phẩm...' : `${all.length} sản phẩm phù hợp (trong ${total} sản phẩm đang bán).`}
        />
        <SeasonTabs
          value={productSeason}
          onChange={(next) => navigate(`/seasons/${next}`)}
          counts={{ xuan: groups.xuan.length, ha: groups.ha.length, thu: groups.thu.length, dong: groups.dong.length }}
        />
        {isLoading ? <ProductSkeleton count={8} /> : products.length ? <ProductGrid products={products} /> : (
          <EmptyState title="Chưa có sản phẩm cho mùa này" description="Bạn có thể chọn mùa khác để khám phá thêm." />
        )}
        {!isLoading && !showAll && all.length > 8 && (
          <div className="mt-8 text-center">
            <button type="button" onClick={() => setShowAll(true)} className="border border-ink px-6 py-3 text-xs font-bold uppercase tracking-wider hover:bg-ink hover:text-white">
              Xem thêm {all.length - 8} sản phẩm
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
