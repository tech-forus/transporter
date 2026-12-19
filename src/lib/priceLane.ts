// One sample shipment priced like the shipper's price: a port of freight-compare-backend/utils/sampleQuote.js that also
// reports the volumetric weight. Runs in the browser, so the calculator answers as you type (no network).
import { computeCharges, computeSurchargeLines, gstPercentOf, odaPlan, type Entry } from './chargeFormulas.js';

export interface LaneInput { from: Entry; to: Entry; kg: number; box: [number, number, number]; boxes: number; invoice: number }
export interface LaneQuote {
  rate: number; kg: number; boxes: number; box: number[]; invoice: number;
  volumetricKg: number; billedKg: number;
  freight: number; docket: number; fov: number; oda: number; fuel: number; other: number; gst: number; total: number;
}
export type LaneResult = LaneQuote | { error: string };

const r2 = (x: number) => Math.round(x * 100) / 100;

export function priceLane(pr: any, zoneRates: Record<string, Record<string, number>>, l: LaneInput): LaneResult {
  const rate = zoneRates?.[l.from.zone]?.[l.to.zone];
  if (!rate) return { error: `No rate between ${l.from.zone} and ${l.to.zone}.` };
  const volumetric = (l.box[0] * l.box[1] * l.box[2] * l.boxes) / (pr.divisor || pr.kFactor || 5000);
  const weight = Math.max(volumetric, l.kg);
  const base = rate * weight;
  const plan = odaPlan(pr, l.from, l.to, false);
  const c = computeCharges(plan.pr, base, weight, new Set(plan.on ? ['oda'] : []), l.invoice, l.boxes, 0);
  const extra = computeSurchargeLines(pr.surcharges, {
    baseFreight: base, chargeableWeight: weight, standardSubtotal: c.totalCharges, numBoxes: l.boxes, gstPercent: gstPercentOf(pr),
  }).total;
  return {
    rate, kg: l.kg, boxes: l.boxes, box: l.box, invoice: l.invoice,
    volumetricKg: r2(volumetric), billedKg: r2(Math.max(weight, pr.minWeight || 0)),
    freight: c.effectiveBaseFreight, docket: c.docketCharge,
    fov: r2(c.rovCharges + c.insuaranceCharges), oda: c.odaCharges, fuel: c.fuelCharges,
    other: r2(c.totalCharges - c.gstAmount - c.effectiveBaseFreight - c.docketCharge - c.rovCharges - c.insuaranceCharges - c.odaCharges - c.fuelCharges + extra),
    gst: c.gstAmount, total: r2(c.totalCharges + extra),
  };
}
