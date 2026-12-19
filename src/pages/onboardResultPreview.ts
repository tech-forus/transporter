// DEV-ONLY sample of the "Check your zone rates" screen, so it can be looked at without uploading files.
// Remove this file and the "Preview review screen" bar in OnboardPage.tsx after review.
import type { Partner, Result } from './OnboardPage';

const ZONES = ['C1', 'C2', 'E1', 'E2', 'N1', 'N2', 'N3', 'N4', 'NE1', 'NE2', 'S1', 'S2', 'S3', 'S4', 'W1', 'W2'];
const zoneRates = (seed: number) => Object.fromEntries(ZONES.map((r, i) => [r, Object.fromEntries(ZONES.map((c, j) => [c, +(7 + ((i * 7 + j * 5 + seed) % 23) + (i === j ? -3 : 0)).toFixed(1)]))]));

const SERVICE = [{ pincode: 110001, zone: 'N1' }, { pincode: 110002, zone: 'N1' }, { pincode: 679532, zone: 'S4', isOda: true, odaTier: 1 }, { pincode: 400001, zone: 'W1' }, { pincode: 560001, zone: 'S1' }];
const LANE = { from: SERVICE[0], to: SERVICE[2], kg: 100, box: [50, 40, 40], boxes: 4, invoice: 50000 };

const withLeh = (zr: Record<string, Record<string, number>>) => Object.fromEntries(Object.entries(zr).map(([r, row]) => [r, { ...row, X3: +(row.N4 + 5).toFixed(1) }]));

const partner = (name: string, seed: number, assumed: Partner['assumed']): Partner => ({
  name, courier: seed ? name : '', assumed, zoneRates: seed === 0 ? withLeh(zoneRates(seed)) : zoneRates(seed), derived: seed === 0 ? [{ zone: 'X3', label: 'Leh–Ladakh', how: 'N4 + ₹5/kg' }] : [], service: SERVICE, lane: LANE, oda: { 1: 9323 }, noPickup: 0, noDelivery: 0,
  priceRate: seed === 0 ? {} : { docketCharges: 50, fuel: 5, gstPct: 18, divisor: 2700, minWeight: 15, minCharges: 350, rovCharges: { v: 0.4, f: 100, basis: 'invoice', combine: 'max' }, odaCharges: { type: 'per_kg_minimum', perKg: 3, minimum: 450 } }, // deliberi shows the missing-charges state, the others the price
  values: [['CFT divisor (L x B x H in cm / divisor = kg)', 2700], ['Min Chargeable Weight (kg)', 15], ['Min Chargeable Freight (₹)', 350], ['Docket / CN charge (₹)', 50], ['Fuel surcharge (%)', 0], ['FOV', 'FOV 0.4% of invoice value, minimum ₹100'], ['ODA 1', '₹3/kg, minimum ₹450']],
  quote: { lane: '110001 N1 → 679532 S4', kg: 100, boxes: 4, box: [50, 40, 40], invoice: 50000, billedKg: 118.52, rate: 14.2, freight: 1682.96, docket: 50, fov: 200, oda: 450, fuel: 0, other: 0, gst: 0, total: 2382.96 + seed },
});

export const PREVIEW_RESULT: Result = {
  partners: [
    partner('deliberi', 0, [{ id: 'oda_col', text: "'ODA' column: False = normal area, True = ODA 1, (blank) = normal area" }]),
    partner('DP World', 1, []),
    partner('Rivigo', 2, []),
  ],
  notPriced: [],
  ignored: [],
};
