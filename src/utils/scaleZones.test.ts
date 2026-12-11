import { describe, it, expect } from 'vitest';
import { scaleZones } from './scaleZones';

describe('scaleZones', () => {
  it('lowers every rate by the percent, to 2 decimals, and keeps blanks at 0', () => {
    expect(scaleZones({ N: { N: 10, S: 20.5, E: 0 } }, 10)).toEqual({ N: { N: 9, S: 18.45, E: 0 } });
  });
  it('0% changes nothing and does not touch the input', () => {
    const z = { N: { S: 7.77 } };
    expect(scaleZones(z, 0)).toEqual({ N: { S: 7.77 } });
    scaleZones(z, 10);
    expect(z).toEqual({ N: { S: 7.77 } });
  });
});
