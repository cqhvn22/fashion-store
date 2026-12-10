import { describe, expect, it } from 'vitest';
import { reportPeriod } from '../features/admin/reportPeriods';

describe('Kỳ báo cáo cửa hàng', () => {
  it('lấy tuần từ thứ Hai, kể cả khi đi qua năm mới', () => {
    expect(reportPeriod('week', '2027-01-01')).toMatchObject({
      from: '2026-12-28', to: '2027-01-04', bucket: 'day',
    });
  });

  it('chọn đúng ngày kết thúc của kỳ ngày, tháng nhuận và năm', () => {
    expect(reportPeriod('day', '2024-02-29')).toMatchObject({ from: '2024-02-29', to: '2024-03-01', bucket: 'hour' });
    expect(reportPeriod('month', '2024-02-29')).toMatchObject({ from: '2024-02-01', to: '2024-03-01', bucket: 'day' });
    expect(reportPeriod('year', '2024-06-02')).toMatchObject({ from: '2024-01-01', to: '2025-01-01', bucket: 'month' });
  });
});
