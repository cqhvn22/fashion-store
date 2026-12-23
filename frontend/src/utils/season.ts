import type { Product } from '../types/models';

export type SeasonKey = 'xuan' | 'ha' | 'thu' | 'dong';
export type HolidayKey = 'noel' | 'tet' | 'halloween' | 'trung-thu' | 'bien';
export type ThemeKey = SeasonKey | HolidayKey;

export const SEASON_KEYS: SeasonKey[] = ['xuan', 'ha', 'thu', 'dong'];
export const HOLIDAY_KEYS: HolidayKey[] = ['noel', 'tet', 'halloween', 'trung-thu', 'bien'];
export const THEME_KEYS: ThemeKey[] = [...SEASON_KEYS, ...HOLIDAY_KEYS];

export type SeasonEffect = 'petal' | 'sun' | 'leaf' | 'snow' | 'lantern' | 'bat' | 'wave';

export interface ThemeInfo {
  key: ThemeKey;
  kind: 'season' | 'holiday';
  name: string;
  tempRange: string;
  /** Màu nhấn, dùng cho chữ và nút */
  accent: string;
  soft: string;
  gradient: string;
  headline: string;
  message: string;
  tip: string;
  effect: SeasonEffect;
  /** Ảnh bìa WebP trong public/images/covers */
  cover: string;
  /** Ảnh bìa tối thì chữ phải trắng */
  tone: 'light' | 'dark';
  /** Nhóm sản phẩm theo mùa đi kèm với giao diện này */
  productSeason: SeasonKey;
  /** Khoảng ngày mặc định của dịp lễ, dạng MM-DD (admin chỉnh được) */
  window?: { start: string; end: string };
  /** Ghi chú cho quản trị viên, ví dụ Tết tính theo âm lịch */
  note?: string;
}

/** Giữ tên cũ cho phần mã đã dùng SeasonInfo. */
export type SeasonInfo = ThemeInfo;

const season = (info: Omit<ThemeInfo, 'kind' | 'cover' | 'productSeason'> & { key: SeasonKey }): ThemeInfo => ({
  ...info, kind: 'season', cover: `/images/covers/${info.key}.webp`, productSeason: info.key,
});
const holiday = (info: Omit<ThemeInfo, 'kind' | 'cover'> & { key: HolidayKey }): ThemeInfo => ({
  ...info, kind: 'holiday', cover: `/images/covers/${info.key}.webp`,
});

export const THEMES: Record<ThemeKey, ThemeInfo> = {
  xuan: season({
    key: 'xuan', name: 'Xuân', tempRange: '18–26°C', accent: '#d6336c', soft: '#fdf0f4', tone: 'light', effect: 'petal',
    gradient: 'linear-gradient(120deg,#fde2ea 0%,#fff4f7 55%,#e8f6ee 100%)',
    headline: 'Xuân về, diện đồ nhẹ nhàng',
    message: 'Trời se lạnh, nắng nhẹ và mưa phùn: áo gió mỏng, sơ mi và quần kaki là lựa chọn dễ phối.',
    tip: 'Mang theo một lớp áo khoác mỏng cho buổi sáng sớm và tối.',
  }),
  ha: season({
    key: 'ha', name: 'Hè', tempRange: '28–38°C', accent: '#e8590c', soft: '#fff6e0', tone: 'light', effect: 'sun',
    gradient: 'linear-gradient(120deg,#ffe8a3 0%,#fff6e0 55%,#d9f3f1 100%)',
    headline: 'Hè rực rỡ, mát từng khoảnh khắc',
    message: 'Nắng nóng, độ ẩm cao: ưu tiên vải mỏng, thấm hút mồ hôi, áo phông, polo, sơ mi cộc và quần short.',
    tip: 'Chọn màu sáng và đội mũ khi ra nắng.',
  }),
  thu: season({
    key: 'thu', name: 'Thu', tempRange: '20–28°C', accent: '#b45309', soft: '#fdf1e3', tone: 'light', effect: 'leaf',
    gradient: 'linear-gradient(120deg,#f8d9b0 0%,#fdf1e3 55%,#efe6cf 100%)',
    headline: 'Thu dịu dàng, phối nhiều lớp',
    message: 'Sáng tối se lạnh, trưa vẫn nắng: áo nỉ mỏng, sơ mi flannel, jacket nhẹ và quần jeans, kaki.',
    tip: 'Phối nhiều lớp để dễ cởi bớt khi trời ấm lên.',
  }),
  dong: season({
    key: 'dong', name: 'Đông', tempRange: '8–16°C', accent: '#1d4ed8', soft: '#eaf2fb', tone: 'light', effect: 'snow',
    gradient: 'linear-gradient(120deg,#cfe0f5 0%,#eaf2fb 55%,#f4f7fb 100%)',
    headline: 'Đông ấm áp, không ngại gió lạnh',
    message: 'Rét đậm, gió mùa: áo phao, áo nỉ lót lông, áo len, quần nỉ, tất và mũ len giữ ấm.',
    tip: 'Ưu tiên lớp giữ nhiệt bên trong và áo phao hoặc áo dạ bên ngoài.',
  }),
  noel: holiday({
    key: 'noel', name: 'Giáng sinh', tempRange: 'Mùa lạnh', accent: '#dc2626', soft: '#fee2e2', tone: 'dark', effect: 'snow',
    gradient: 'linear-gradient(120deg,#7f1d1d 0%,#b91c1c 55%,#14532d 100%)', productSeason: 'dong',
    window: { start: '12-10', end: '12-26' },
    headline: 'Giáng sinh an lành, quà tặng ấm áp',
    message: 'Chọn áo ấm và phụ kiện làm quà cho người thân mùa Giáng sinh.',
    tip: 'Mua sớm để kịp giao trước đêm 24/12.',
  }),
  tet: holiday({
    key: 'tet', name: 'Tết Nguyên Đán', tempRange: 'Đầu xuân', accent: '#b91c1c', soft: '#fee2e2', tone: 'dark', effect: 'petal',
    gradient: 'linear-gradient(120deg,#991b1b 0%,#dc2626 55%,#7f1d1d 100%)', productSeason: 'xuan',
    window: { start: '01-20', end: '02-20' },
    headline: 'Xuân sum vầy, Tết an khang',
    message: 'Đón năm mới cùng những bộ đồ mới cho ngày sum họp.',
    tip: 'Đặt sớm để kịp nhận đồ mới trước đêm giao thừa.',
    note: 'Tết 2027: mùng 1 là 06/02/2027. Chỉnh lại khoảng ngày trước mỗi Tết.',
  }),
  halloween: holiday({
    key: 'halloween', name: 'Halloween', tempRange: 'Cuối thu', accent: '#ea580c', soft: '#ffedd5', tone: 'dark', effect: 'bat',
    gradient: 'linear-gradient(120deg,#1e1b4b 0%,#4c1d95 55%,#7c2d12 100%)', productSeason: 'thu',
    window: { start: '10-15', end: '10-31' },
    headline: 'Halloween rùng rợn, phối đồ cá tính',
    message: 'Phối áo tối màu cùng jacket và phụ kiện cho đêm hóa trang.',
    tip: 'Thêm một điểm nhấn màu cam để tạo nét riêng.',
  }),
  'trung-thu': holiday({
    key: 'trung-thu', name: 'Tết Trung Thu', tempRange: 'Giữa thu', accent: '#f59e0b', soft: '#fef3c7', tone: 'dark', effect: 'lantern',
    gradient: 'linear-gradient(120deg,#0f172a 0%,#1e3a8a 55%,#312e81 100%)', productSeason: 'thu',
    window: { start: '09-01', end: '09-28' },
    headline: 'Trăng rằm đoàn viên',
    message: 'Chọn trang phục sáng màu cho buổi tối ngắm trăng và rước đèn.',
    tip: 'Chọn áo dài hoặc sơ mi sáng màu cho đêm rước đèn.',
    note: 'Trung Thu 2026 là 25/09, 2027 là 15/09. Chỉnh lại khoảng ngày mỗi năm.',
  }),
  bien: holiday({
    key: 'bien', name: 'Biển mùa hè', tempRange: '28–38°C', accent: '#0284c7', soft: '#e0f2fe', tone: 'light', effect: 'wave',
    gradient: 'linear-gradient(120deg,#bae6fd 0%,#e0f2fe 55%,#fef3c7 100%)', productSeason: 'ha',
    window: { start: '06-01', end: '08-31' },
    headline: 'Hè ra biển, diện đồ thật mát',
    message: 'Quần short, áo phông, dép, mũ và túi chống nước cho chuyến đi biển mùa hè.',
    tip: 'Đội mũ và mang dép quai hậu khi đi biển.',
  }),
};

/** Giữ tên cũ: chỉ bốn mùa. */
export const SEASONS: Record<SeasonKey, ThemeInfo> = {
  xuan: THEMES.xuan, ha: THEMES.ha, thu: THEMES.thu, dong: THEMES.dong,
};

export const isSeasonKey = (value: unknown): value is SeasonKey =>
  typeof value === 'string' && (SEASON_KEYS as string[]).includes(value);
export const isThemeKey = (value: unknown): value is ThemeKey =>
  typeof value === 'string' && (THEME_KEYS as string[]).includes(value);

/** Mùa theo tháng dương lịch ở Hà Nội: Xuân 2–4, Hè 5–8, Thu 9–11, Đông 12–1. */
export function seasonByMonth(month: number): SeasonKey {
  if (month >= 2 && month <= 4) return 'xuan';
  if (month >= 5 && month <= 8) return 'ha';
  if (month >= 9 && month <= 11) return 'thu';
  return 'dong';
}

/** Ngày hiện tại theo giờ Việt Nam, không phụ thuộc múi giờ của máy khách. */
export function vietnamToday(now: Date = new Date()): { year: number; month: number; day: number; md: string } {
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: 'numeric', day: 'numeric' }).formatToParts(now);
  const get = (type: string) => Number(parts.find((item) => item.type === type)?.value);
  const [year, month, day] = [get('year'), get('month'), get('day')];
  return { year, month, day, md: `${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}` };
}

/** Tháng (1–12) theo giờ Việt Nam. */
export const vietnamMonth = (now: Date = new Date()): number => vietnamToday(now).month;

/** Khoảng ngày có thể vắt qua năm mới (vd 12-20 → 01-05). */
export const inRange = (md: string, start: string, end: string): boolean =>
  start <= end ? md >= start && md <= end : md >= start || md <= end;

/** Số ngày còn lại tới hết ngày cuối của khoảng (0 = hôm nay là ngày cuối). */
export function daysLeftInWindow(today: { year: number; md: string }, end: string): number {
  const [em, ed] = end.split('-').map(Number);
  const [tm, td] = today.md.split('-').map(Number);
  let endYear = today.year;
  if (em < tm || (em === tm && ed < td)) endYear += 1;
  return Math.round((Date.UTC(endYear, em - 1, ed) - Date.UTC(today.year, tm - 1, td)) / 86400000);
}

const DAYS_IN_MONTH = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
/** Ghép ngày và tháng thành "MM-DD"; trả về null nếu không có ngày đó. */
export function toMd(day: number, month: number): string | null {
  if (!Number.isInteger(day) || !Number.isInteger(month) || month < 1 || month > 12 || day < 1 || day > DAYS_IN_MONTH[month - 1]) return null;
  return `${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

/**
 * Điều chỉnh mùa theo nhiệt độ thật: <= 16°C là Đông, >= 30°C là Hè; ở giữa giữ mùa theo lịch,
 * riêng ngày dịu mát giữa mùa hè hoặc ngày ấm giữa mùa đông thì chuyển sang Thu hoặc Xuân.
 */
export function seasonByTemperature(temperature: number, calendar: SeasonKey): SeasonKey {
  if (temperature <= 16) return 'dong';
  if (temperature >= 30) return 'ha';
  if (calendar === 'ha') return 'thu';
  if (calendar === 'dong') return 'xuan';
  return calendar;
}

export type SeasonMode = 'auto' | 'off' | `force:${ThemeKey}`;

export interface ThemeSetting {
  appearance?: Partial<import('../features/season/appearance').Appearance> | null;
  enabled: boolean;
  headline: string;
  message: string;
  /** Chỉ dịp lễ: khoảng ngày áp dụng, dạng MM-DD */
  startMd?: string;
  endMd?: string;
}

export interface SeasonSettings {
  mode: SeasonMode;
  useWeather: boolean;
  seasons: Record<ThemeKey, ThemeSetting>;
}

export const defaultSeasonSettings = (): SeasonSettings => ({
  mode: 'auto',
  useWeather: true,
  seasons: Object.fromEntries(
    THEME_KEYS.map((key) => [key, {
      enabled: true, headline: THEMES[key].headline, message: THEMES[key].message,
      ...(THEMES[key].window ? { startMd: THEMES[key].window!.start, endMd: THEMES[key].window!.end } : {}),
    }]),
  ) as SeasonSettings['seasons'],
});

export interface ResolvedSeason {
  key: ThemeKey | null;
  /** Lý do chọn giao diện này, hiện cho khách và quản trị viên */
  reason: 'holiday' | 'calendar' | 'weather' | 'forced' | 'off' | 'disabled';
}

/**
 * Hàm thuần, dễ kiểm thử. Thứ tự ưu tiên: tắt hẳn > ép một giao diện > dịp lễ đang diễn ra (cần `md`) > mùa theo lịch
 * và nhiệt độ. Không truyền `md` thì bỏ qua dịp lễ.
 */
export function resolveSeason(settings: SeasonSettings, month: number, temperature?: number | null, md?: string): ResolvedSeason {
  if (settings.mode === 'off') return { key: null, reason: 'off' };
  if (settings.mode.startsWith('force:')) {
    const key = settings.mode.slice(6);
    if (isThemeKey(key) && settings.seasons[key]?.enabled) return { key, reason: 'forced' };
    return { key: null, reason: 'disabled' };
  }
  if (md) {
    for (const key of HOLIDAY_KEYS) {
      const cfg = settings.seasons[key];
      if (cfg?.enabled && cfg.startMd && cfg.endMd && inRange(md, cfg.startMd, cfg.endMd)) return { key, reason: 'holiday' };
    }
  }
  const calendar = seasonByMonth(month);
  const useTemp = settings.useWeather && typeof temperature === 'number' && Number.isFinite(temperature);
  const key = useTemp ? seasonByTemperature(temperature as number, calendar) : calendar;
  if (!settings.seasons[key]?.enabled) return { key: null, reason: 'disabled' };
  return { key, reason: key !== calendar ? 'weather' : 'calendar' };
}

const SLUG_PREFIX: Record<string, SeasonKey> = { 'xuan-': 'xuan', 'ha-': 'ha', 'thu-': 'thu', 'dong-': 'dong' };

/** Mùa của các nhóm hàng cũ (ATINO) khi sản phẩm chưa gắn tiền tố mùa trong slug. */
const CATEGORY_SEASONS: Record<string, SeasonKey[]> = {
  'ao-phong': ['ha'],
  'ao-so-mi-ngan-tay': ['ha'],
  'ao-tank-top': ['ha'],
  'quan-short': ['ha'],
  'bo-the-thao-he': ['ha'],
  'ao-polo': ['xuan', 'ha'],
  'quan-gio': ['xuan', 'ha'],
  'ao-so-mi-dai-tay': ['xuan', 'thu'],
  'ao-gio': ['xuan', 'thu'],
  'quan-kaki': ['xuan', 'thu'],
  'quan-jeans': ['xuan', 'thu'],
  'quan-au': ['xuan', 'thu'],
  'ao-jacket': ['thu', 'dong'],
  'ao-ni-thun-dai-tay': ['thu', 'dong'],
  'quan-ni': ['thu', 'dong'],
};

const COLD_WORDS = /(lót lông|lót nỉ|phao|giữ nhiệt|\bdạ\b|len dày|nỉ bông)/i;

/** Các mùa mà sản phẩm phù hợp (rỗng với phụ kiện không theo mùa). Slug có tiền tố mùa thì chỉ thuộc mùa đó. */
export function seasonsOfProduct(product: Pick<Product, 'slug' | 'name'>, categorySlug?: string): SeasonKey[] {
  for (const [prefix, key] of Object.entries(SLUG_PREFIX)) {
    if (product.slug.startsWith(prefix)) return [key];
  }
  if (COLD_WORDS.test(product.name)) return ['dong'];
  return CATEGORY_SEASONS[categorySlug ?? ''] ?? [];
}

/** Gom sản phẩm theo mùa. `categorySlugById` giúp nhận ra nhóm hàng cũ. */
export function groupProductsBySeason(
  products: Product[],
  categorySlugById: Map<string, string>,
): Record<SeasonKey, Product[]> {
  const result: Record<SeasonKey, Product[]> = { xuan: [], ha: [], thu: [], dong: [] };
  for (const product of products) {
    for (const key of seasonsOfProduct(product, categorySlugById.get(product.categoryId))) result[key].push(product);
  }
  return result;
}

/** Sản phẩm của bộ sưu tập mùa (slug có tiền tố mùa) lên đầu, sau đó theo lượt bán. */
export function sortSeasonProducts(products: Product[], key: SeasonKey): Product[] {
  const own = (product: Product) => (product.slug.startsWith(`${key}-`) ? 0 : 1);
  // Sản phẩm có ảnh thật lên trước; sản phẩm chưa có ảnh (ô trống) xuống cuối.
  const noImage = (product: Product) => (product.images?.[0]?.url ? 0 : 1);
  return [...products].sort((a, b) => noImage(a) - noImage(b) || own(a) - own(b) || b.soldCount - a.soldCount || a.name.localeCompare(b.name, 'vi'));
}
