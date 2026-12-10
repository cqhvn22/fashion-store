import { cleanup, fireEvent, render, screen } from '@testing-library/react';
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
      if (url === '/auth/verify-email') return { data: { data: { email } } };
      throw new Error(`Unexpected request to ${url}`);
    });

    render(
      <MemoryRouter initialEntries={['/register']}>
        <Routes>
          <Route path="/register" element={<RegisterPage />} />
          <Route path="/verify-email" element={<VerifyEmailPage />} />
          <Route path="/login" element={<LoginPage />} />
        </Routes>
      </MemoryRouter>,
    );

    fireEvent.change(screen.getByLabelText('Họ và tên'), { target: { value: 'Nguyễn Văn A' } });
    fireEvent.change(screen.getByLabelText('Địa chỉ Email'), { target: { value: email } });
    fireEvent.change(screen.getByLabelText('Số điện thoại'), { target: { value: '0901234567' } });
    fireEvent.change(screen.getByLabelText('Mật khẩu', { exact: true }), { target: { value: 'DemoPass123' } });
    fireEvent.change(screen.getByLabelText('Xác nhận mật khẩu'), { target: { value: 'DemoPass123' } });
    fireEvent.click(screen.getByRole('button', { name: /Gửi mã xác minh/i }));

    const code = await screen.findByLabelText('Mã xác minh');
    expect(screen.getByRole('button', { name: /Gửi lại mã sau/ })).toBeDisabled();
    expect(post).toHaveBeenCalledTimes(1);
    expect(useAuthStore.getState().user).toBeNull();

    fireEvent.change(code, { target: { value: '012345' } });
    fireEvent.click(screen.getByRole('button', { name: 'Xác minh email' }));
    expect(await screen.findByRole('status')).toHaveTextContent('Email đã được xác minh');
    expect(screen.getByLabelText('Địa chỉ Email')).toHaveValue(email);
    expect(post).toHaveBeenLastCalledWith('/auth/verify-email', { registrationId, code: '012345' });
    expect(post).not.toHaveBeenCalledWith('/auth/login', expect.anything());
  });
});
