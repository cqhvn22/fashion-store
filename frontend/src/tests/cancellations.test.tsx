import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { CancellationPanel } from '../components/CancellationPanel';
import { orderService } from '../services/orders';
import type { Order } from '../types/models';

const paid = { id: 'a', status: 'CONFIRMED', paymentMethod: 'PAYOS', paymentStatus: 'PAID', totalAmount: 199000 } as Order;
const request = { id: 'b', requestedAt: '2026-01-01T00:00:00Z', status: 'REQUESTED', lastFour: '4567' } as const;
const recipient = { bank: 'ACB', accountNumber: '001234567', holder: 'NGUYEN AN' };
function show(order: Order, admin = false) {
  const client = new QueryClient();
  return render(<QueryClientProvider client={client}><CancellationPanel order={order} admin={admin} /></QueryClientProvider>);
}
afterEach(() => { vi.restoreAllMocks(); });

it('submits the recipient without a client-supplied amount and keeps leading zeros', async () => {
  const send = vi.spyOn(orderService, 'requestCancellation').mockResolvedValue({ ...paid, cancellation: request });
  show(paid);
  fireEvent.click(screen.getByText('Yêu cầu hủy đơn'));
  for (const [label, value] of [['Ngân hàng', recipient.bank], ['Số tài khoản', recipient.accountNumber], ['Tên chủ', recipient.holder]]) {
    fireEvent.change(screen.getByLabelText(new RegExp(label)), { target: { value } });
  }
  fireEvent.click(screen.getByText('Gửi yêu cầu hủy'));
  await waitFor(() => expect(send).toHaveBeenCalledWith('a', recipient));
});

it('shows only the account suffix to the owner and prevents resubmission', () => {
  const get = vi.spyOn(orderService, 'refundDetails');
  show({ ...paid, cancellation: request });
  expect(screen.getByText(/•••• 4567/)).toBeTruthy();
  expect(screen.queryByRole('button')).toBeNull();
  expect(get).not.toHaveBeenCalled();
});

it('requires a new review after rejection', () => {
  show({ ...paid, cancellation: { ...request, status: 'REJECTED', reason: 'Sai ngân hàng' } });
  expect(screen.getByText(/Sai ngân hàng/)).toBeTruthy();
  expect(screen.getByText('Gửi lại yêu cầu hủy')).toBeTruthy();
});

it.each([{ paymentMethod: 'COD' }, { paymentStatus: 'PENDING' }, { status: 'PROCESSING' }, { status: 'DELIVERED' }])(
  'hides requests on ineligible orders %j', change => {
    show({ ...paid, ...change } as Order);
    expect(screen.queryByRole('button')).toBeNull();
  },
);

it('makes approval and refund separate admin actions', async () => {
  vi.spyOn(orderService, 'refundDetails').mockResolvedValue({ ...recipient, paidAt: request.requestedAt, providerOrderCode: 123456, amount: paid.totalAmount, canRefund: false });
  const review = vi.spyOn(orderService, 'reviewCancellation').mockResolvedValue(paid);
  vi.spyOn(window, 'confirm').mockReturnValue(true);
  show({ ...paid, cancellation: request }, true);
  expect(await screen.findByText(recipient.accountNumber)).toBeTruthy();
  expect(screen.queryByText('Xác nhận đã hoàn tiền')).toBeNull();
  fireEvent.click(screen.getByText('Duyệt hủy đơn'));
  await waitFor(() => expect(review).toHaveBeenCalledWith('a', 'b', { action: 'APPROVED' }));
});
