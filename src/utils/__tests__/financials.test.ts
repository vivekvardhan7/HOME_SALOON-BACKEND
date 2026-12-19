import { calculateFromBase, calculateFromTotal } from '../financials';

describe('calculateFromBase', () => {
  it('computes 16% VAT, 15% platform commission, 85% vendor payout on the base price', () => {
    const result = calculateFromBase(100);
    expect(result).toEqual({
      baseAmount: 100,
      vatAmount: 16,
      totalAmount: 116,
      platformCommission: 15,
      vendorPayout: 85,
    });
  });

  it('rounds to 2 decimal places', () => {
    const result = calculateFromBase(33.333);
    expect(result.baseAmount).toBe(33.33);
    expect(result.vatAmount).toBe(5.33); // 33.333 * 0.16 = 5.33328 -> 5.33
    expect(result.totalAmount).toBeCloseTo(38.67, 2);
  });

  it('clamps negative input to 0 instead of producing a negative charge', () => {
    const result = calculateFromBase(-50);
    expect(result).toEqual({
      baseAmount: 0,
      vatAmount: 0,
      totalAmount: 0,
      platformCommission: 0,
      vendorPayout: 0,
    });
  });

  it('treats non-numeric input as 0 rather than throwing or returning NaN', () => {
    const result = calculateFromBase(NaN);
    expect(result.baseAmount).toBe(0);
    expect(Number.isNaN(result.totalAmount)).toBe(false);
  });

  it('base + vat always adds up to total (no rounding drift for whole-number inputs)', () => {
    for (const base of [0, 1, 10, 99, 250, 1000]) {
      const r = calculateFromBase(base);
      expect(r.baseAmount + r.vatAmount).toBeCloseTo(r.totalAmount, 2);
    }
  });
});

describe('calculateFromTotal', () => {
  // NOTE: despite the name difference, calculateFromTotal is currently an
  // exact duplicate of calculateFromBase — both treat their input as the
  // pre-tax base amount, not a tax-inclusive total. This test pins that
  // down so a future "fix" to one doesn't silently change behavior without
  // the other being updated (or the duplication being intentionally
  // resolved) — see the vendor booking route (bookings.ts) which relies on
  // this exact behavior for at-salon order totals.
  it('behaves identically to calculateFromBase for the same input', () => {
    expect(calculateFromTotal(100)).toEqual(calculateFromBase(100));
    expect(calculateFromTotal(0)).toEqual(calculateFromBase(0));
    expect(calculateFromTotal(-10)).toEqual(calculateFromBase(-10));
  });
});
