import { BadRequestException } from '@nestjs/common';
import { ReportsService } from './reports.service.js';

describe('ReportsService date ranges', () => {
  it('rejects invalid dashboard ranges before starting a snapshot', () => {
    const db = { transaction: vi.fn() };
    const service = new ReportsService(db as never, {} as never);
    expect(() =>
      service.dashboard({ from: '2026-02-30', to: '2026-03-01' }),
    ).toThrow(BadRequestException);
    expect(db.transaction).not.toHaveBeenCalled();
  });
  it('rejects impossible dates and reversed ranges before querying', async () => {
    const db = { query: vi.fn() };
    const service = new ReportsService(db as never, {} as never);
    await expect(
      service.sales({ from: '2026-02-30', to: '2026-03-01', groupBy: 'day' }),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      service.sales({ from: '2026-03-02', to: '2026-03-01', groupBy: 'day' }),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      service.sales({ from: '0000-01-01', to: '0000-01-02', groupBy: 'day' }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(db.query).not.toHaveBeenCalled();
  });

  it('binds Phnom Penh range and group as SQL parameters', async () => {
    const db = { query: vi.fn().mockResolvedValue([]) };
    const service = new ReportsService(db as never, {} as never);
    const result = await service.sales({
      from: '2026-12-01',
      to: '2026-12-02',
      groupBy: 'month',
    });
    expect(result.rows).toEqual([]);
    expect(db.query.mock.calls[0]?.[1]).toEqual([
      '2026-12-01',
      '2026-12-02',
      'month',
    ]);
    expect(db.query.mock.calls[0]?.[0]).toContain(
      "AT TIME ZONE 'Asia/Phnom_Penh'",
    );
  });
});
