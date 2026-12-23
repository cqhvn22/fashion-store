import axios, { type InternalAxiosRequestConfig } from 'axios';
import type { ApiError } from '../types/models';
export const mockMode = import.meta.env.VITE_ENABLE_MOCK !== 'false';
export const useDbAuth = import.meta.env.VITE_USE_DB_AUTH === 'true' || !mockMode;
export const useDbCatalog = import.meta.env.VITE_USE_DB_CATALOG === 'true' || !mockMode;
export const useDbOrders = import.meta.env.VITE_USE_DB_ORDERS === 'true' || !mockMode;
export const useDbAi = import.meta.env.VITE_USE_DB_AI === 'true' || !mockMode;
const legacyAccessKey = 'fashionhub_access_token';
const refreshKey = 'fashionhub_refresh_token';
const configuredBase = import.meta.env.VITE_API_BASE_URL ?? '/api/v1';
// A phone on the LAN must call the current web host, not its own loopback interface.
export const baseURL = /^https?:\/\/(localhost|127\.0\.1):8080\/api\/v1\/?$/.test(configuredBase)
  && !['localhost', '127.0.0.1'].includes(window.location.hostname) ? '/api/v1' : configuredBase;
let accessToken: string | null = null;
export function hasAccessToken() { return accessToken !== null; }
export function currentAccessToken() { return accessToken; }
export function saveTokens(nextAccessToken: string, refreshToken: string) {
  accessToken = nextAccessToken;
  localStorage.setItem(refreshKey, refreshToken);
}
export function clearTokens() {
  accessToken = null;
  sessionStorage.removeItem(legacyAccessKey);
  localStorage.removeItem(refreshKey);
}
export function savedRefreshToken() { return localStorage.getItem(refreshKey); }
let refreshPromise: Promise<string> | null = null;
export function refreshAccessToken(): Promise<string> {
  if (!refreshPromise) {
    refreshPromise = axios.post<{ data: { accessToken: string; refreshToken: string } }>(
      `${baseURL}/auth/refresh`, { refreshToken: savedRefreshToken() },
      { timeout: 12000 },
    ).then(({ data }) => {
      saveTokens(data.data.accessToken, data.data.refreshToken);
      return data.data.accessToken;
    }).catch((error) => {
      clearTokens();
      window.dispatchEvent(new Event('fashionhub-auth-expired'));
      throw error;
    }).finally(() => { refreshPromise = null; });
  }
  return refreshPromise;
}
export const httpClient = axios.create({
  baseURL,
  timeout: 12000,
});
httpClient.interceptors.request.use((config) => {
  if (accessToken) config.headers.Authorization = `Bearer ${accessToken}`;
  return config;
});
httpClient.interceptors.response.use(
  (response) => response,
  async (error: unknown) => {
    if (axios.isAxiosError(error)) {
      if (error.config?.signal?.aborted) return Promise.reject(error);
      const original = error.config as (InternalAxiosRequestConfig & { _retry?: boolean }) | undefined;
      if (error.response?.status === 401 && !original?.url?.startsWith('/auth/')) {
        if (original && !original._retry && savedRefreshToken()) {
          original._retry = true;
          try {
            const token = await refreshAccessToken();
            original.headers.Authorization = `Bearer ${token}`;
            return httpClient(original);
          } catch { /* The failed refresh is handled below. */ }
        }
        clearTokens();
        window.dispatchEvent(new Event('fashionhub-auth-expired'));
        return Promise.reject(new Error('Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.'));
      }
      if (error.response?.status === 413) {
        const isImage = /\/(admin|reviews)\/media\/?$/.test(original?.url ?? '');
        return Promise.reject(new Error(isImage
          ? 'Ảnh vượt giới hạn tải lên của máy chủ. Vui lòng giảm dung lượng ảnh và thử lại.'
          : 'Dữ liệu gửi lên quá lớn. Vui lòng giảm dung lượng và thử lại.'));
      }
      const data = error.response?.data as (Partial<ApiError> & { detail?: string }) | undefined;
      return Promise.reject(
        Object.assign(new Error(
          data?.message ?? data?.detail ??
            (error.response?.status === 403
              ? 'Bạn không có quyền thực hiện thao tác này.'
              : 'Không thể kết nối máy chủ. Vui lòng thử lại.'),
        ), { status: error.response?.status }),
      );
    }
    return Promise.reject(error);
  },
);
