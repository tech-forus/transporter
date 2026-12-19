// The browser copy of the pricing engine must give exactly the prices the backend gave (priceGoldens.json, made by the backend).
import { describe, it, expect } from 'vitest';
import goldens from './priceGoldens.json';
import { priceLane, type LaneInput } from './priceLane';

describe('priceLane (browser copy of the backend engine)', () => {
  it('has cases', () => expect(goldens.length).toBeGreaterThan(30));
  it.each(goldens.map((c, i) => [i, c] as const))('case %i matches the backend', (_i, c) => {
    const got = priceLane(c.pr, c.zoneRates as any, c.lane as unknown as LaneInput) as any;
    const { lane: _lane, ...want } = c.expected as any;
    const { volumetricKg: _v, ...mine } = JSON.parse(JSON.stringify(got)); // the fixture cannot hold -0
    expect(mine).toEqual(want);
  });
  it('reports the volumetric weight', () => {
    const c = goldens[0];
    const got = priceLane(c.pr, c.zoneRates as any, c.lane as unknown as LaneInput) as any;
    const [l, b, h] = c.lane.box; const div = (c.pr as any).divisor || (c.pr as any).kFactor || 5000;
    expect(got.volumetricKg).toBeCloseTo((l * b * h * c.lane.boxes) / div, 1);
  });
});
