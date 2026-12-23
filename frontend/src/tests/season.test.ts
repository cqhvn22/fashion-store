import { describe, expect, it } from 'vitest';
import { parseWeather, weatherLabel } from '../services/weather';
import {
  HOLIDAY_KEYS,
  SEASONS,
  SEASON_KEYS,
  THEMES,
  THEME_KEYS,
  daysLeftInWindow,
  defaultSeasonSettings,
  inRange,
  toMd,
  vietnamToday,
  groupProductsBySeason,
  resolveSeason,
  seasonByMonth,
  seasonByTemperature,
  seasonsOfProduct,
  sortSeasonProducts,
  vietnamMonth,
} from '../utils/season';
import type { Product } from '../types/models';

const product = (slug: string, name = 'Sản phẩm', categoryId = 'c1', soldCount = 0) =>
  ({ id: slug, slug, name, categoryId, soldCount }) as Product;

describe('seasonByMonth', () => {
  it('chia bốn mùa theo tháng ở Hà Nội', () => {
    expect([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map(seasonByMonth)).toEqual([
      'dong', 'xuan', 'xuan', 'xuan', 'ha', 'ha', 'ha', 'ha', 'thu', 'thu', 'thu', 'dong',
    ]);
  });

  it('vietnamMonth dùng giờ Việt Nam, không dùng múi giờ máy', () => {
    // 31/12 18:00 UTC đã là 01/01 giờ Việt Nam
    expect(vietnamMonth(new Date('2026-12-31T18:00:00Z'))).toBe(1);
    expect(vietnamMonth(new Date('2026-12-21T09:00:00Z'))).toBe(12);
  });
});

describe('seasonByTemperature', () => {
  it('lạnh từ 16°C trở xuống là Đông, nóng từ 30°C là Hè', () => {
    expect(seasonByTemperature(16, 'ha')).toBe('dong');
    expect(seasonByTemperature(8, 'xuan')).toBe('dong');
    expect(seasonByTemperature(30, 'dong')).toBe('ha');
    expect(seasonByTemperature(35, 'thu')).toBe('ha');
  });

  it('nhiệt độ vừa phải thì giữ mùa theo lịch, trừ ngày dịu giữa hè và ngày ấm giữa đông', () => {
    expect(seasonByTemperature(22, 'xuan')).toBe('xuan');
    expect(seasonByTemperature(24, 'thu')).toBe('thu');
    expect(seasonByTemperature(25, 'ha')).toBe('thu');
    expect(seasonByTemperature(22, 'dong')).toBe('xuan');
  });
});

describe('resolveSeason', () => {
  const settings = () => defaultSeasonSettings();

  it('tự động theo tháng khi chưa có nhiệt độ', () => {
    expect(resolveSeason(settings(), 7, null)).toEqual({ key: 'ha', reason: 'calendar' });
    expect(resolveSeason(settings(), 12, undefined)).toEqual({ key: 'dong', reason: 'calendar' });
  });

  it('dùng nhiệt độ thật khi khác mùa theo lịch', () => {
    expect(resolveSeason(settings(), 12, 22)).toEqual({ key: 'xuan', reason: 'weather' });
    expect(resolveSeason(settings(), 7, 14)).toEqual({ key: 'dong', reason: 'weather' });
  });

  it('bỏ qua nhiệt độ khi quản trị tắt thời tiết', () => {
    const s = settings();
    s.useWeather = false;
    expect(resolveSeason(s, 7, 14)).toEqual({ key: 'ha', reason: 'calendar' });
  });

  it('tắt hẳn, ép một mùa, và mùa bị tắt', () => {
    const s = settings();
    s.mode = 'off';
    expect(resolveSeason(s, 7, 30)).toEqual({ key: null, reason: 'off' });
    s.mode = 'force:thu';
    expect(resolveSeason(s, 7, 30)).toEqual({ key: 'thu', reason: 'forced' });
    s.seasons.thu.enabled = false;
    expect(resolveSeason(s, 7, 30)).toEqual({ key: null, reason: 'disabled' });
    s.mode = 'auto';
    s.seasons.ha.enabled = false;
    expect(resolveSeason(s, 7, null)).toEqual({ key: null, reason: 'disabled' });
  });

  it('chế độ ép mùa không hợp lệ thì không áp dụng mùa nào', () => {
    const s = settings();
    s.mode = 'force:mua-khac' as never;
    expect(resolveSeason(s, 7, 30).key).toBeNull();
  });

  it('mỗi mùa có đủ thông tin hiển thị', () => {
    for (const key of SEASON_KEYS) {
      expect(SEASONS[key].headline.length).toBeGreaterThan(5);
      expect(SEASONS[key].accent).toMatch(/^#[0-9a-f]{6}$/i);
    }
  });
});

describe('seasonsOfProduct', () => {
  it('tiền tố mùa trong slug quyết định mùa duy nhất', () => {
    expect(seasonsOfProduct(product('xuan-ao-gio'), 'ao-phong')).toEqual(['xuan']);
    expect(seasonsOfProduct(product('ha-quan-short'))).toEqual(['ha']);
    expect(seasonsOfProduct(product('thu-ao-ni'))).toEqual(['thu']);
    expect(seasonsOfProduct(product('dong-ao-phao'))).toEqual(['dong']);
  });

  it('hàng cũ theo nhóm hàng, từ khóa giữ ấm đẩy sang Đông', () => {
    expect(seasonsOfProduct(product('ao-phong-x'), 'ao-phong')).toEqual(['ha']);
    expect(seasonsOfProduct(product('ao-jacket-x'), 'ao-jacket')).toEqual(['thu', 'dong']);
    expect(seasonsOfProduct(product('ao-gio-x', 'Áo Gió Lót Lông'), 'ao-gio')).toEqual(['dong']);
    expect(seasonsOfProduct(product('day-lung-x'), 'day-lung')).toEqual([]);
  });
});

describe('groupProductsBySeason và sortSeasonProducts', () => {
  it('gom sản phẩm vào từng mùa', () => {
    const groups = groupProductsBySeason(
      [product('ha-a', 'A', 'c1'), product('ao-phong-b', 'B', 'c2'), product('khong-mua', 'C', 'c3')],
      new Map([['c2', 'ao-phong'], ['c3', 'day-lung']]),
    );
    expect(groups.ha.map((p) => p.slug)).toEqual(['ha-a', 'ao-phong-b']);
    expect(groups.xuan).toEqual([]);
  });

  it('bộ sưu tập mùa lên trước, sau đó theo lượt bán', () => {
    const list = [product('ao-phong-b', 'B', 'c', 900), product('ha-a', 'A', 'c', 10), product('ha-c', 'C', 'c', 50)];
    expect(sortSeasonProducts(list, 'ha').map((p) => p.slug)).toEqual(['ha-c', 'ha-a', 'ao-phong-b']);
  });
});

describe('weather', () => {
  it('đọc phản hồi Open-Meteo', () => {
    const w = parseWeather({ current: { temperature_2m: 17.26, relative_humidity_2m: 81.4, weather_code: 3 } }, 1);
    expect(w).toEqual({ temperature: 17.3, humidity: 81, code: 3, label: 'Nhiều mây', fetchedAt: 1 });
  });

  it('phản hồi thiếu hoặc sai thì trả về null', () => {
    expect(parseWeather(null)).toBeNull();
    expect(parseWeather({})).toBeNull();
    expect(parseWeather({ current: {} })).toBeNull();
    expect(parseWeather({ current: { temperature_2m: 'abc' } })).toBeNull();
  });

  it('nhãn thời tiết theo mã WMO', () => {
    expect(weatherLabel(0)).toBe('Trời quang');
    expect(weatherLabel(53)).toBe('Mưa phùn');
    expect(weatherLabel(81)).toBe('Mưa rào');
    expect(weatherLabel(96)).toBe('Có dông');
  });
});

describe('dịp lễ', () => {
  const settings = () => defaultSeasonSettings();

  it('trong khoảng ngày lễ thì giao diện lễ thắng mùa và nhiệt độ', () => {
    expect(resolveSeason(settings(), 12, 25, '12-24')).toEqual({ key: 'noel', reason: 'holiday' });
    expect(resolveSeason(settings(), 10, 20, '10-31')).toEqual({ key: 'halloween', reason: 'holiday' });
    expect(resolveSeason(settings(), 9, 28, '09-15')).toEqual({ key: 'trung-thu', reason: 'holiday' });
    expect(resolveSeason(settings(), 2, 20, '02-06')).toEqual({ key: 'tet', reason: 'holiday' });
    expect(resolveSeason(settings(), 7, 33, '07-10')).toEqual({ key: 'bien', reason: 'holiday' });
  });

  it('ngoài khoảng ngày lễ thì quay về mùa', () => {
    expect(resolveSeason(settings(), 12, null, '12-30')).toEqual({ key: 'dong', reason: 'calendar' });
    expect(resolveSeason(settings(), 11, null, '11-05')).toEqual({ key: 'thu', reason: 'calendar' });
  });

  it('không truyền ngày thì bỏ qua dịp lễ', () => {
    expect(resolveSeason(settings(), 12, null)).toEqual({ key: 'dong', reason: 'calendar' });
  });

  it('tắt một dịp lễ thì mùa thường được dùng', () => {
    const s = settings();
    s.seasons.noel.enabled = false;
    expect(resolveSeason(s, 12, null, '12-24')).toEqual({ key: 'dong', reason: 'calendar' });
  });

  it('quản trị đổi khoảng ngày Tết theo năm', () => {
    const s = settings();
    s.seasons.tet.startMd = '02-01';
    s.seasons.tet.endMd = '02-10';
    expect(resolveSeason(s, 1, null, '01-25').key).toBe('dong');
    expect(resolveSeason(s, 2, null, '02-05')).toEqual({ key: 'tet', reason: 'holiday' });
  });

  it('có thể ép một dịp lễ', () => {
    const s = settings();
    s.mode = 'force:halloween';
    expect(resolveSeason(s, 1, null, '01-01')).toEqual({ key: 'halloween', reason: 'forced' });
  });

  it('mỗi giao diện có ảnh bìa và nhóm sản phẩm hợp lệ', () => {
    expect(THEME_KEYS).toHaveLength(SEASON_KEYS.length + HOLIDAY_KEYS.length);
    for (const key of THEME_KEYS) {
      expect(THEMES[key].cover).toBe(`/images/covers/${key}.webp`);
      expect(SEASON_KEYS).toContain(THEMES[key].productSeason);
    }
    for (const key of HOLIDAY_KEYS) expect(THEMES[key].window).toBeTruthy();
  });
});

describe('ngày tháng', () => {
  it('inRange xử lý khoảng vắt qua năm mới', () => {
    expect(inRange('12-31', '12-20', '01-05')).toBe(true);
    expect(inRange('01-03', '12-20', '01-05')).toBe(true);
    expect(inRange('06-01', '12-20', '01-05')).toBe(false);
  });

  it('toMd kiểm tra ngày có thật', () => {
    expect(toMd(15, 12)).toBe('12-15');
    expect(toMd(29, 2)).toBe('02-29');
    expect(toMd(30, 2)).toBeNull();
    expect(toMd(31, 4)).toBeNull();
    expect(toMd(1, 13)).toBeNull();
    expect(toMd(Number.NaN, 5)).toBeNull();
  });

  it('daysLeftInWindow đếm ngược tới ngày cuối, kể cả sang năm sau', () => {
    expect(daysLeftInWindow({ year: 2026, md: '12-22' }, '12-26')).toBe(4);
    expect(daysLeftInWindow({ year: 2026, md: '12-26' }, '12-26')).toBe(0);
    expect(daysLeftInWindow({ year: 2026, md: '12-30' }, '01-05')).toBe(6);
  });

  it('vietnamToday trả về ngày giờ Việt Nam', () => {
    expect(vietnamToday(new Date('2026-12-31T18:00:00Z'))).toMatchObject({ year: 2027, month: 1, day: 1, md: '01-01' });
  });
});
