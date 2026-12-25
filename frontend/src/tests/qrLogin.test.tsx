// @vitest-environment-options {"url":"http://192.168.1.82:3000/login"}
import { act, cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, expect, it, vi } from 'vitest';
import { QrLogin } from '../features/auth/QrLogin';
import { extractQrApprovalToken } from '../features/auth/QrScanPage';
import { clearTokens, httpClient } from '../services/httpClient';
import { demoUsers } from '../mocks/catalog';
import { useAuthStore } from '../stores/authStore';

afterEach(() => {
  cleanup();
  clearTokens();
  useAuthStore.setState({ user: null });
  vi.restoreAllMocks();
  vi.useRealTimers();
});

it.each(['ADMIN', 'USER'])('điều hướng sau khi xác nhận QR theo quyền %s', async role => {
  const user = demoUsers.find(item => item.role === role)!;
  vi.spyOn(httpClient, 'post').mockResolvedValueOnce({
    data: { data: { approvalToken: 'approve', claimToken: 'claim' } },
  }).mockResolvedValueOnce({
    data: { data: { status: 'approved', session: { user, accessToken: 'test', refreshToken: 'test' } } },
  });
  render(<MemoryRouter><Routes>
    <Route path="/" element={<QrLogin returnTo="/checkout" />} />
    <Route path="/admin" element={<p>Dashboard</p>} />
    <Route path="/checkout" element={<p>Checkout</p>} />
  </Routes></MemoryRouter>);
  expect(await screen.findByText(role === 'ADMIN' ? 'Dashboard' : 'Checkout')).toBeInTheDocument();
});

it('shows a QR immediately, rotates after two minutes and stops on unmount', async () => {
  vi.useFakeTimers();
  let count = 0;
  const post = vi.spyOn(httpClient, 'post').mockImplementation(async url => {
    if (url === '/auth/qr/start') {
      count++;
      return { data: { data: { approvalToken: 'token' + count, claimToken: 'claim' + count } } };
    }
    return { data: { data: { status: 'pending' } } };
  });
  const view = render(<MemoryRouter><QrLogin returnTo="/" /></MemoryRouter>);
  await act(async () => { await vi.advanceTimersByTimeAsync(0); });
  expect(screen.getByText('TOKEN1')).toBeTruthy();
  await act(async () => { await vi.advanceTimersByTimeAsync(119999); });
  expect(count).toBe(1);
  await act(async () => { await vi.advanceTimersByTimeAsync(1); });
  expect(screen.getByText('TOKEN2')).toBeTruthy();
  expect(count).toBe(2);
  view.unmount();
  post.mockClear();
  await vi.advanceTimersByTimeAsync(121000);
  expect(post).not.toHaveBeenCalled();
});

it('extracts approval token from QR URL or raw 43-char token', () => {
  const token = 'A'.repeat(43);
  expect(extractQrApprovalToken(token)).toBe(token);
  expect(extractQrApprovalToken(`http://192.168.1.82:3000/login/qr#${token}`)).toBe(token);
  expect(extractQrApprovalToken(`/login/qr#${token}`)).toBe(token);
  expect(extractQrApprovalToken('https://example.com/not-a-qr')).toBeNull();
  expect(extractQrApprovalToken('short')).toBeNull();
});
