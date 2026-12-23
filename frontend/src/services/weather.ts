export interface WeatherNow {
  temperature: number;
  humidity: number | null;
  code: number;
  label: string;
  fetchedAt: number;
}

/** Hà Nội. Open-Meteo miễn phí, không cần khóa API và cho phép gọi từ trình duyệt. */
export const HANOI = { latitude: 21.0285, longitude: 105.8542, name: 'Hà Nội' };

export function weatherLabel(code: number): string {
  if (code === 0) return 'Trời quang';
  if (code <= 2) return 'Ít mây';
  if (code === 3) return 'Nhiều mây';
  if (code === 45 || code === 48) return 'Sương mù';
  if (code >= 51 && code <= 57) return 'Mưa phùn';
  if (code >= 61 && code <= 67) return 'Có mưa';
  if (code >= 71 && code <= 77) return 'Có tuyết';
  if (code >= 80 && code <= 82) return 'Mưa rào';
  if (code >= 95) return 'Có dông';
  return 'Có mây';
}

export function parseWeather(payload: unknown, now = Date.now()): WeatherNow | null {
  const current = (payload as { current?: Record<string, unknown> } | null)?.current;
  const temperature = Number(current?.temperature_2m);
  if (!current || current.temperature_2m == null || !Number.isFinite(temperature)) return null;
  const code = Number(current.weather_code ?? 0);
  const humidity = Number(current.relative_humidity_2m);
  return {
    temperature: Math.round(temperature * 10) / 10,
    humidity: Number.isFinite(humidity) ? Math.round(humidity) : null,
    code,
    label: weatherLabel(code),
    fetchedAt: now,
  };
}

/** Trả về null nếu không lấy được (mất mạng, bị chặn, hết thời gian): giao diện tự dùng mùa theo lịch. */
export async function fetchHanoiWeather(timeoutMs = 5000): Promise<WeatherNow | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const url =
      `https://api.open-meteo.com/v1/forecast?latitude=${HANOI.latitude}&longitude=${HANOI.longitude}` +
      '&current=temperature_2m,relative_humidity_2m,weather_code&timezone=Asia%2FBangkok';
    const response = await fetch(url, { signal: controller.signal });
    if (!response.ok) return null;
    return parseWeather(await response.json());
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}
