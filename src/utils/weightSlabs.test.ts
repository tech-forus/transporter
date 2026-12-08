import { describe, it, expect } from 'vitest';
import { withBandEnds, bandProblem, newBand } from './weightSlabs';

describe('weight bands', () => {
  it('ends each band where the next heavier one starts, in any list order', () => {
    const out = withBandEnds([{ fromKg: 500, zoneRates: {} }, { fromKg: 100, zoneRates: {} }]);
    expect(out.map((s) => [s.fromKg, s.toKg])).toEqual([[500, null], [100, 500]]);
  });
  it('flags an empty or repeated start weight', () => {
    expect(bandProblem([{ fromKg: 0, zoneRates: {} }])).toMatch(/above 0/);
    expect(bandProblem([{ fromKg: 100, zoneRates: {} }, { fromKg: 100, zoneRates: {} }])).toMatch(/same weight/);
    expect(bandProblem([{ fromKg: 100, zoneRates: {} }])).toBeNull();
  });
  it('adds a band above the heaviest, copying the rates on screen', () => {
    const z = { N1: { W1: 12 } };
    const b = newBand([{ fromKg: 100, zoneRates: {} }], z);
    expect(b.fromKg).toBe(200);
    expect(b.zoneRates).toEqual(z);
    expect(b.zoneRates).not.toBe(z);
    expect(newBand([], z).fromKg).toBe(100);
  });
});
