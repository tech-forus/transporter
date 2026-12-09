import { describe, it, expect } from 'vitest';
import { parseChargeSentence, describeParsedCharge, plainReview } from './contractExtras';

describe('parseChargeSentence', () => {
  it('reads "minimum or percent, whichever is higher"', () => {
    expect(parseChargeSentence('Minimum ₹75 or 0.2% of invoice value, whichever is higher')).toEqual({ kind: 'pct_min', pct: 0.2, minimum: 75, basis: 'invoice' });
    expect(parseChargeSentence('FOV will be minimum 75/- or 0.2% whichever will be higher')).toMatchObject({ kind: 'pct_min', pct: 0.2, minimum: 75 });
    expect(parseChargeSentence('Rs 1,200 or 2% of freight')).toMatchObject({ kind: 'pct_min', pct: 2, minimum: 1200, basis: 'freight' });
  });
  it('reads per kg, per kg with minimum, percent and flat', () => {
    expect(parseChargeSentence('₹8/kg, minimum ₹800')).toEqual({ kind: 'per_kg_min', perKg: 8, minimum: 800 });
    expect(parseChargeSentence('2 per kg')).toEqual({ kind: 'per_kg', perKg: 2 });
    expect(parseChargeSentence('1.5% of invoice')).toEqual({ kind: 'pct', pct: 1.5, basis: 'invoice' });
    expect(parseChargeSentence('Rs. 150')).toEqual({ kind: 'flat', fixed: 150 });
  });
  it('returns null when unclear', () => {
    expect(parseChargeSentence('')).toBeNull();
    expect(parseChargeSentence('as per actuals')).toBeNull();
    expect(parseChargeSentence('0%')).toBeNull();
  });
  it('describes in plain words', () => {
    expect(describeParsedCharge({ kind: 'pct_min', pct: 0.2, minimum: 75, basis: 'invoice' })).toBe('0.2% of invoice value, but not less than ₹75');
  });
});

describe('plainReview', () => {
  it('hides field names', () => {
    const r = plainReview({ field: 'priceRate.rovCharges.basis', quote: 'x', reason: 'raw' });
    expect(r.title).toBe('ROV / FOV charge');
    expect(r.text).not.toMatch(/priceRate/);
  });
});
