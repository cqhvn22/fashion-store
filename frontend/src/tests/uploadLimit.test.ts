import { AxiosError, AxiosHeaders } from 'axios';
import { expect, it } from 'vitest';
import { httpClient } from '../services/httpClient';

it.each([
  ['/admin/media', 'Ảnh vượt giới hạn tải lên'],
  ['/reviews/media', 'Ảnh vượt giới hạn tải lên'],
  ['/admin/banners', 'Dữ liệu gửi lên quá lớn'],
])('reports oversized requests instead of a connection failure at %s', async (url, message) => {
  await expect(httpClient.post(url, null, {
    adapter: async (config) => {
      throw new AxiosError('Request failed', 'ERR_BAD_REQUEST', config, undefined, {
        config, status: 413, statusText: 'Request Entity Too Large',
        headers: new AxiosHeaders(), data: '<html>413 Request Entity Too Large</html>',
      });
    },
  })).rejects.toThrow(message);
});
