import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { httpClient, useDbOrders } from '../../services/httpClient';
import { orderService } from '../../services/orders';
import type { Order, OrderStatus } from '../../types/models';

const storeDate = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: '2-digit', day: '2-digit' });
const storeHour = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Ho_Chi_Minh', hour: '2-digit', hourCycle: 'h23' });
const dateLabel = new Intl.DateTimeFormat('vi-VN', { timeZone: 'UTC', day: 'numeric', month: 'numeric', year: 'numeric' });
const dateKey = (date: Date) => date.toISOString().slice(0, 10);
type Period = 'day' | 'week' | 'month' | 'year';
type Bucket = 'hour' | 'day' | 'month';
type RecentOrder = Pick<Order, 'id' | 'orderCode' | 'status' | 'paymentStatus' | 'paymentMethod' | 'totalAmount'>;
type PeriodReport = {
  totals: { status: OrderStatus; count: number; value: number }[];
  chart: { bucket: string; revenue: number }[];
  recent: RecentOrder[];
};

export function reportPeriod(period: Period, reference: string) {
  const start = new Date(`${reference}T00:00:00Z`);
  if (period === 'week') start.setUTCDate(start.getUTCDate() - (start.getUTCDay() + 6) % 7);
  if (period === 'month' || period === 'year') start.setUTCDate(1);
  if (period === 'year') start.setUTCMonth(0);
  const end = new Date(start);
  if (period === 'month') end.setUTCMonth(end.getUTCMonth() + 1);
  else if (period === 'year') end.setUTCFullYear(end.getUTCFullYear() + 1);
  else end.setUTCDate(end.getUTCDate() + (period === 'week' ? 7 : 1));
  const bucket: Bucket = period === 'day' ? 'hour' : period === 'year' ? 'month' : 'day';
  return { start, end, from: dateKey(start), to: dateKey(end), bucket };
}

function bucketKey(date: string, hour: string, bucket: Bucket) {
  if (bucket === 'month') return `${date.slice(0, 7)}-01T00:00`;
  return `${date}T${bucket === 'hour' ? hour : '00'}:00`;
}

async function loadReport(from: string, to: string, bucket: Bucket): Promise<PeriodReport> {
  if (useDbOrders) {
    const { data } = await httpClient.get<{ data: PeriodReport }>('/admin/statistics/period', { params: { from, to, bucket } });
    return data.data;
  }
  const orders = (await orderService.list()).filter((order) => {
    const day = storeDate.format(new Date(order.createdAt));
    return day >= from && day < to;
  });
  const totals = new Map<OrderStatus, PeriodReport['totals'][number]>();
  const revenue = new Map<string, number>();
  for (const order of orders) {
    const total = totals.get(order.status) ?? { status: order.status, count: 0, value: 0 };
    total.count += 1;
    total.value += order.totalAmount;
    totals.set(order.status, total);
    if (order.status === 'DELIVERED') {
      const date = new Date(order.createdAt);
      const key = bucketKey(storeDate.format(date), storeHour.format(date), bucket);
      revenue.set(key, (revenue.get(key) ?? 0) + order.totalAmount);
    }
  }
  return { totals: [...totals.values()], chart: [...revenue].map(([bucket, revenue]) => ({ bucket, revenue })), recent: orders.slice(0, 5) };
}

export function usePeriodReport() {
  const [period, setPeriod] = useState<Period>('month');
  const [reference, setReference] = useState(() => storeDate.format(new Date()));
  const { start, end, from, to, bucket } = reportPeriod(period, reference);
  const query = useQuery({
    queryKey: ['admin-orders', 'period', from, to, bucket],
    queryFn: () => loadReport(from, to, bucket),
  });
  const totals = query.data?.totals ?? [];
  const revenueByBucket = new Map(query.data?.chart.map((point) => [point.bucket, point.revenue]) ?? []);
  const chart: { label: string; revenue: number }[] = [];
  for (const point = new Date(start); point < end;) {
    const day = dateKey(point);
    const hour = point.toISOString().slice(11, 13);
    const key = bucketKey(day, hour, bucket);
    const label = bucket === 'hour' ? `${hour}:00` : bucket === 'month'
      ? `Thg ${point.getUTCMonth() + 1}` : `${point.getUTCDate()}/${point.getUTCMonth() + 1}`;
    chart.push({ label, revenue: revenueByBucket.get(key) ?? 0 });
    if (bucket === 'hour') point.setUTCHours(point.getUTCHours() + 1);
    else if (bucket === 'month') point.setUTCMonth(point.getUTCMonth() + 1);
    else point.setUTCDate(point.getUTCDate() + 1);
  }
  const inclusiveEnd = new Date(end);
  inclusiveEnd.setUTCDate(end.getUTCDate() - 1);
  const picker = <div className="mb-6 flex flex-wrap items-end gap-3">
    <label className="form-label mb-0">Kỳ báo cáo
      <select className="field mt-1" value={period} onChange={(event) => setPeriod(event.target.value as Period)}>
        <option value="day">Ngày</option><option value="week">Tuần</option>
        <option value="month">Tháng</option><option value="year">Năm</option>
      </select>
    </label>
    <label className="form-label mb-0">Ngày tham chiếu
      <input className="field mt-1" type="date" min="2000-01-01" max="2099-12-31" value={reference}
        onChange={(event) => { if (event.target.validity.valid && event.target.value) setReference(event.target.value); }} />
    </label>
    <p className="pb-2 text-sm text-slate-600">{dateLabel.format(start)} – {dateLabel.format(inclusiveEnd)}</p>
  </div>;
  return {
    picker, chart, recent: query.data?.recent ?? [], error: query.error, isPending: query.isPending,
    total: totals.reduce((sum, group) => sum + group.count, 0),
    count: (status: OrderStatus) => totals.find((group) => group.status === status)?.count ?? 0,
    revenue: totals.find((group) => group.status === 'DELIVERED')?.value ?? 0,
  };
}
