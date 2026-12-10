import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { LoginPage, RegisterPage, VerifyEmailPage } from '../features/auth/AuthPages';
import { clearTokens, httpClient } from '../services/httpClient';
import { useAuthStore } from '../stores/authStore';

vi.mock('../services/httpClient', async (importOriginal) => {
  const original = await importOriginal<typeof import('../services/httpClient')>();
  return { ...original, useDbAuth: true };
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  clearTokens();
  useAuthStore.setState({ user: null });
});

describe('Xác minh email đăng ký', () => {
  it('yêu cầu mã trước khi tạo phiên đăng nhập và đưa khách về đăng nhập sau khi xác minh', async () => {
    const email = 'member@example.test';
    const registrationId = '76f34d6e-b566-4e65-a269-4d0f5e18795f';
    const post = vi.spyOn(httpClient, 'post').mockImplementation(async (url) => {
      if (url === '/auth/register') return { data: { data: { registrationId, email, resendAfterSeconds: 60 } } };
      if (url === '/auth/verification-status') return { data: { data: { deliveryStatus: 'ACCEPTED' } } };
      if (url === '/auth/verify-email') return { data: { data: { email } } };
      throw new Error(`Unexpected request to ${url}`);
    });

    render(
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter initialEntries={['/register']}>
          <Routes>
            <Route path="/register" element={<RegisterPage />} />
            <Route path="/verify-email" element={<VerifyEmailPage />} />
            <Route path="/login" element={<LoginPage />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    );

    fireEvent.change(screen.getByLabelText('Họ và tên'), { target: { value: 'Nguyễn Văn A' } });
    fireEvent.change(screen.getByLabelText('Địa chỉ Email'), { target: { value: email } });
    fireEvent.change(screen.getByLabelText('Số điện thoại'), { target: { value: '0901234567' } });
    fireEvent.change(screen.getByLabelText('Mật khẩu', { exact: true }), { target: { value: 'DemoPass123' } });
    fireEvent.change(screen.getByLabelText('Xác nhận mật khẩu'), { target: { value: 'DemoPass123' } });
    fireEvent.click(screen.getByRole('button', { name: /Gửi mã xác minh/i }));

    const code = await screen.findByLabelText('Mã xác minh');
    expect(await screen.findByText(/Dịch vụ email đã nhận yêu cầu/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Gửi lại mã sau/ })).toBeDisabled();
    expect(post).toHaveBeenCalledWith('/auth/verification-status', { registrationId });
    expect(useAuthStore.getState().user).toBeNull();

    fireEvent.change(code, { target: { value: '012345' } });
    fireEvent.click(screen.getByRole('button', { name: 'Xác minh email' }));
    expect(await screen.findByText(/Email đã được xác minh/)).toBeInTheDocument();
    expect(screen.getByLabelText('Địa chỉ Email')).toHaveValue(email);
    expect(post).toHaveBeenLastCalledWith('/auth/verify-email', { registrationId, code: '012345' });
    expect(post).not.toHaveBeenCalledWith('/auth/login', expect.anything());
  });

  it('báo lỗi khi dịch vụ email từ chối gửi mã', async () => {
    vi.spyOn(httpClient, 'post').mockResolvedValue({ data: { data: { deliveryStatus: 'FAILED' } } });
    render(
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter initialEntries={[{
          pathname: '/verify-email',
          state: { registrationId: '76f34d6e-b566-4e65-a269-4d0f5e18795f', email: 'member@example.test' },
        }]}>
          <VerifyEmailPage />
        </MemoryRouter>
      </QueryClientProvider>,
    );
    expect(await screen.findByRole('alert')).toHaveTextContent('Không gửi được mã xác minh');
    expect(screen.getByRole('button', { name: 'Gửi lại mã' })).toBeEnabled();
  });
});
