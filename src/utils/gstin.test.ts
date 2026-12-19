import { describe, it, expect } from 'vitest';
import { validateGST, isGstinPrefix } from './gstin';

describe('GSTIN check', () => {
  it('accepts Telangana (36) and Andhra Pradesh (37) numbers with a correct check digit', () => {
    expect(validateGST('36AAACH7409R1Z2')).toBe('');
    expect(validateGST('37AAACH7409R1Z0')).toBe('');
  });
  it('refuses an unknown state code, a wrong length and a wrong check digit, each with its own reason', () => {
    expect(validateGST('40AAACH7409R1Z2')).toMatch(/state code/i);
    expect(validateGST('36AAACH7409R1Z')).toMatch(/15 characters/);
    expect(validateGST('36AAACH7409R1Z1')).toMatch(/checksum/);
  });
  it('lets a number be typed digit by digit', () => {
    expect(isGstinPrefix('36AAA')).toBe(true);
    expect(isGstinPrefix('3A')).toBe(false);
  });
});
