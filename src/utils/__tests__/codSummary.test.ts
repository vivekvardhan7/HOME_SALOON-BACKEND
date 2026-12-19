import { summarizeCod } from '../codSummary';

describe('summarizeCod', () => {
  it('splits rows into pending vs collected based on the collected status', () => {
    const rows = [
      { total_amount: 50, payment_status: 'COD_PENDING' },
      { total_amount: 100, payment_status: 'SUCCESS' },
      { total_amount: 25, payment_status: 'COD_PENDING' },
    ];

    expect(summarizeCod(rows, 'SUCCESS')).toEqual({
      pending_count: 2,
      pending_amount: 75,
      collected_count: 1,
      collected_amount: 100,
    });
  });

  it('uses a different collected-status value for at-salon bookings (COD_COLLECTED, not SUCCESS)', () => {
    const rows = [
      { total_amount: 40, payment_status: 'COD_PENDING' },
      { total_amount: 60, payment_status: 'COD_COLLECTED' },
    ];

    // Admin finance treats at-home SUCCESS and at-salon COD_COLLECTED as
    // the two different "collected" values — this pins that distinction.
    expect(summarizeCod(rows, 'COD_COLLECTED').collected_amount).toBe(60);
    expect(summarizeCod(rows, 'SUCCESS').collected_amount).toBe(0);
  });

  it('returns all-zero buckets for an empty or null list, not an error', () => {
    expect(summarizeCod([], 'SUCCESS')).toEqual({
      pending_count: 0,
      pending_amount: 0,
      collected_count: 0,
      collected_amount: 0,
    });
    expect(summarizeCod(null, 'SUCCESS')).toEqual({
      pending_count: 0,
      pending_amount: 0,
      collected_count: 0,
      collected_amount: 0,
    });
  });

  it('treats a non-numeric total_amount as 0 instead of producing NaN totals', () => {
    const rows = [{ total_amount: 'not-a-number' as any, payment_status: 'COD_PENDING' }];
    const result = summarizeCod(rows, 'SUCCESS');
    expect(result.pending_amount).toBe(0);
    expect(Number.isNaN(result.pending_amount)).toBe(false);
  });
});
