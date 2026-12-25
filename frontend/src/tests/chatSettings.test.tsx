import { afterEach, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { httpClient } from '../services/httpClient';
import { ChatModelSettings } from '../features/admin/ChatModelSettings';
import { ChatWidget } from '../features/chat/ChatWidget';

vi.mock('../features/chat/preparePhoto', () => ({ preparePhoto: async () => 'test-photo-base64' }));
afterEach(() => { vi.restoreAllMocks(); localStorage.clear(); });

it('chuyển mô hình từ OpenRouter sang Gemini và lưu tùy chọn dự phòng', async () => {
  const defaults = { openrouter: 'openrouter/free', gemini: 'gemini-2.5-flash' };
  const current = { defaults, configured: { openrouter: true, gemini: true },
    provider: 'openrouter', model: defaults.openrouter, allowFallback: false };
  const selected = { provider: 'gemini', model: defaults.gemini, allowFallback: true };
  vi.spyOn(httpClient, 'get').mockResolvedValue({ data: { data: current } });
  const put = vi.spyOn(httpClient, 'put').mockResolvedValue({ data: { data: { ...current, ...selected } } });
  render(<QueryClientProvider client={new QueryClient()}><ChatModelSettings /></QueryClientProvider>);
  fireEvent.change(await screen.findByLabelText('Nhà cung cấp'), { target: { value: 'gemini' } });
  fireEvent.click(screen.getByRole('checkbox'));
  fireEvent.click(screen.getByText('Lưu cấu hình'));
  await screen.findByText('Đã lưu mô hình trả lời.');
  expect(put).toHaveBeenCalledWith('/admin/ai/chat-settings', selected);
});

it('xem trước, gỡ và gửi ảnh mà không ghi ảnh vào lịch sử', async () => {
  const post = vi.spyOn(httpClient, 'post').mockResolvedValue({
    data: { data: { id: 'result', role: 'ASSISTANT', content: 'Gợi ý phối đồ theo ảnh' } },
  });
  render(<MemoryRouter><ChatWidget /></MemoryRouter>);
  fireEvent.click(screen.getByRole('button', { name: 'Mở tư vấn mua sắm' }));
  const attach = async () => {
    fireEvent.change(screen.getByLabelText('Chọn tệp ảnh'), { target: { files: [new File([], 'image.jpg')] } });
    await screen.findByAltText('Ảnh trang phục đã chọn');
  };
  await attach();
  fireEvent.click(screen.getByLabelText('Bỏ ảnh'));
  expect(screen.getByLabelText('Gửi')).toBeDisabled();
  await attach();
  fireEvent.click(screen.getByLabelText('Gửi'));
  await screen.findByText('Gợi ý phối đồ theo ảnh');
  expect(post.mock.calls[0][1]).toMatchObject({ image: 'test-photo-base64' });
  expect(localStorage.getItem('fashionhub_active_chat_messages:guest')).not.toContain('test-photo-base64');
});
