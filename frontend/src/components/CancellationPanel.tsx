import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { orderService, type CancellationDecision, type RefundRecipient } from '../services/orders';
import type { Order } from '../types/models';
import { formatCurrency, formatDate } from '../utils/format';

const labels = {
  REQUESTED: 'Chờ duyệt hủy',
  APPROVED: 'Đã hủy · Chờ hoàn tiền',
  REJECTED: 'Yêu cầu hủy bị từ chối',
  REFUNDED: 'Đã hoàn tiền',
};

export function CancellationBadge({ order, status }: {
  order?: Order;
  status?: NonNullable<Order['cancellation']>['status'] | null;
}) {
  const state = status ?? order?.cancellation?.status;
  if (!state || state === 'REFUNDED') return null;
  return <span className="block text-xs font-semibold text-amber-900 bg-amber-50 px-2 py-1 w-fit">{labels[state]}</span>;
}

function useRefreshOrder(admin = false) {
  const client = useQueryClient();
  return (updated: Order) => {
    client.setQueryData(['order', updated.id, admin ? 'admin' : updated.userId], updated);
    for (const key of ['orders', 'admin-orders', 'order', 'products', 'admin-products', 'notifications']) {
      void client.invalidateQueries({ queryKey: [key] });
    }
  };
}

function RequestForm({ order }: { order: Order }) {
  const [open, setOpen] = useState(false);
  const refresh = useRefreshOrder();
  const send = useMutation({
    mutationFn: (recipient: RefundRecipient) => orderService.requestCancellation(order.id, recipient),
    onSuccess: refresh,
    gcTime: 0,
    retry: false,
  });
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const read = (key: string) => String(data.get(key) ?? '').trim();
    if (!send.isPending) send.mutate({ bank: read('bank'), accountNumber: read('accountNumber'), holder: read('holder') });
  }
  if (!open) return <button className="btn-outline" onClick={() => setOpen(true)}>
    {order.cancellation ? 'Gửi lại yêu cầu hủy' : 'Yêu cầu hủy đơn'}
  </button>;
  return <form autoComplete="off" onSubmit={submit} className="space-y-3">
    <h3 className="font-bold text-base">Tài khoản nhận tiền hoàn</h3>
    <p>Kiểm tra kỹ thông tin trước khi gửi. Cửa hàng sẽ đối chiếu khoản thanh toán {formatCurrency(order.totalAmount)} trước khi duyệt hủy.</p>
    <fieldset disabled={send.isPending} className="grid gap-3 sm:grid-cols-2">
      <label>Ngân hàng *
        <input name="bank" className="field w-full mt-1" placeholder="Ví dụ: Vietcombank" required minLength={2} maxLength={100} />
      </label>
      <label>Số tài khoản *
        <input name="accountNumber" className="field w-full mt-1" placeholder="Nhập số tài khoản, không nhập số thẻ"
          type="text" inputMode="numeric" required pattern="[0-9]{4,30}" title="Nhập từ 4 đến 30 chữ số" maxLength={30} />
      </label>
      <label className="sm:col-span-2">Tên chủ tài khoản *
        <input name="holder" className="field w-full mt-1" placeholder="Họ và tên theo tài khoản ngân hàng" required minLength={2} maxLength={120} />
      </label>
    </fieldset>
    <p className="text-xs">Không cung cấp mật khẩu, mã PIN hay OTP. Đơn sẽ tạm dừng xử lý khi chờ duyệt.</p>
    {send.error && <p role="alert" className="field-error">{send.error.message}</p>}
    <div className="flex gap-2 flex-wrap">
      <button className="btn-primary" disabled={send.isPending}>{send.isPending ? 'Đang gửi…' : 'Gửi yêu cầu hủy'}</button>
      <button type="button" disabled={send.isPending} className="btn-outline" onClick={() => { send.reset(); setOpen(false); }}>Quay lại</button>
    </div>
  </form>;
}

function Review({ order, request }: { order: Order; request: NonNullable<Order['cancellation']> }) {
  const [reason, setReason] = useState('');
  const [reference, setReference] = useState('');
  const [rejecting, setRejecting] = useState(false);
  const details = useQuery({
    queryKey: ['refund-recipient', order.id, request.id, request.status],
    queryFn: () => orderService.refundDetails(order.id, request.id),
    gcTime: 0, retry: false,
  });
  const review = useMutation({
    mutationFn: (decision: CancellationDecision) => orderService.reviewCancellation(order.id, request.id, decision),
    onSuccess: useRefreshOrder(true),
    retry: false,
  });
  const recipient = details.data;
  const approved = request.status === 'APPROVED';
  const amount = formatCurrency(order.totalAmount);
  return <fieldset className="min-w-0 space-y-3" disabled={review.isPending}>
    {details.isPending && <p>Đang tải giao dịch…</p>}
    {details.error && <p role="alert">{details.error.message} <button className="underline" onClick={() => void details.refetch()}>Thử lại</button></p>}
    {recipient && <div className="grid gap-2 sm:grid-cols-2 break-words">
      <div>PayOS #{recipient.providerOrderCode}<br /><strong>{formatCurrency(recipient.amount)}</strong> · {formatDate(recipient.paidAt)}</div>
      <div>{recipient.bank} · <strong className="select-all break-all">{recipient.accountNumber}</strong><br />{recipient.holder}</div>
    </div>}
    {!approved && !rejecting && <>
      <p>Đối chiếu giao dịch PayOS và xác minh người nhận trước khi duyệt. Duyệt hủy sẽ hoàn kho. Bạn cần chuyển tiền riêng qua ngân hàng.</p>
      <div className="flex gap-2 flex-wrap">
        <button className="btn-primary" disabled={!recipient || details.isError || recipient.amount !== order.totalAmount}
          onClick={() => { if (window.confirm('Đã đối chiếu giao dịch và thông tin nhận tiền? Duyệt hủy đơn ' + order.orderCode + ' và hoàn kho?')) review.mutate({ action: 'APPROVED' }); }}>
          Duyệt hủy đơn
        </button>
        <button className="btn-outline" onClick={() => setRejecting(true)}>Từ chối</button>
      </div>
    </>}
    {rejecting && <>
      <label className="block">Lý do từ chối gửi khách hàng
        <input className="field w-full mt-1" maxLength={300} value={reason} onChange={e => setReason(e.target.value)} />
      </label>
      <button disabled={reason.trim().length < 3} className="btn-primary" onClick={() => review.mutate({ action: 'REJECTED', reason: reason.trim() })}>Xác nhận từ chối</button>
      <button className="btn-outline ml-2" onClick={() => setRejecting(false)}>Quay lại</button>
    </>}
    {approved && recipient && (recipient.canRefund ? <>
      <p>Kiểm tra lịch sử giao dịch để tránh chuyển trùng. Chỉ xác nhận sau khi đã hoàn đủ <strong>{amount}</strong> qua ngân hàng.</p>
      <label className="block">Mã giao dịch hoàn tiền
        <input className="field w-full mt-1" value={reference} onChange={e => setReference(e.target.value)} maxLength={100} />
      </label>
      <button className="btn-primary" disabled={reference.trim().length < 3 || details.isError} onClick={() => {
        if (window.confirm('Xác nhận đã chuyển ' + amount + ' cho ' + recipient.holder + '? Thao tác này chỉ ghi nhận kết quả.'))
          review.mutate({ action: 'REFUNDED', reference: reference.trim() });
      }}>Xác nhận đã hoàn tiền</button>
    </> : <p>Chỉ quản trị viên đã duyệt hủy được xử lý và xác nhận khoản hoàn này.</p>)}
    {review.error && <p role="alert" className="field-error">{review.error.message}</p>}
  </fieldset>;
}

export function CancellationPanel({ order, admin = false }: { order: Order; admin?: boolean }) {
  const request = order.cancellation;
  const canRequest = !admin && order.paymentMethod === 'PAYOS' && order.paymentStatus === 'PAID'
    && ['PENDING', 'CONFIRMED'].includes(order.status) && (!request || request.status === 'REJECTED');
  if (!request && !canRequest) return null;
  return <section className="my-4 border rounded-lg p-4 text-sm space-y-3 break-words" aria-label="Hủy đơn và hoàn tiền">
    {request && <>
      <h3 className="font-semibold text-base">{labels[request.status]}</h3>
      <p>Yêu cầu ngày {formatDate(request.requestedAt)} · {formatCurrency(order.totalAmount)}
        {request.lastFour && !admin && ' · Tài khoản •••• ' + request.lastFour}</p>
      {request.reason && <p>Lý do từ chối: {request.reason}</p>}
      {request.refundedAt && <p>Hoàn ngày {formatDate(request.refundedAt)} · Mã giao dịch: {request.reference}</p>}
      {admin && ['REQUESTED', 'APPROVED'].includes(request.status) &&
        <Review key={request.id + request.status} order={order} request={request} />}
      {!admin && request.status === 'REQUESTED' && <p>Đơn đang tạm dừng để cửa hàng đối chiếu thông tin nhận tiền.</p>}
      {!admin && request.status === 'APPROVED' && <p>Cửa hàng sẽ thông báo sau khi chuyển tiền hoàn cho bạn.</p>}
    </>}
    {canRequest && <RequestForm key={request?.id} order={order} />}
  </section>;
}
