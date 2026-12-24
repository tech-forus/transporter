import { describe, it, expect } from 'vitest';
import { readContractExtras, withContractExtras, describeOda } from './contractExtras';
import { parseUtsfOutput } from './standaloneUtsfExtraction';

// Shape taken from the extractor's real output for Skyline's quotation (DeepSeek read, 2026-12-08).
const skyline = {
  pricing: { priceRate: {
    rovCharges: { v: 0.2, f: 75, basis: 'invoice', combine: 'max' },
    odaCharges: { type: 'per_kg_minimum', perKg: 8, minimum: 800 },
  } },
  contract: {
    surcharges: [
      { key: 'mall_delivery', name: 'Mall delivery Charge', formula: 'MAX_FLAT_PKG', value: 1200, value2: 2, optional: true, note: 'minimum 1200/- or 2 per kg' },
      { key: 'handling', name: 'Handling charges', formula: 'PER_BOX', value: 15, value2: null, optional: true, note: 'if above ground floor delivery' },
    ],
    terms: { transitDays: { 'North-1': '1-2' }, paymentDays: 15, paymentModes: ['Cheque', 'RTGS'], atActuals: [] },
    uncertain: [{ field: 'gst', quote: 'GST 18% on Invoice', reason: 'unclear whether GST is included' }],
    outOfScope: [{ what: 'Train rates', quote: 'Ex-Delhi By Train' }],
    unsupported: [{ what: 'Weight doubling', quote: 'charge weight will be charge in Double' }],
  },
};

describe('readContractExtras', () => {
  it('keeps min-or-% ROV, per-kg-minimum ODA, extras, terms and the check list', () => {
    const x = readContractExtras(skyline);
    expect(x.rov).toEqual({ combine: 'max', basis: 'invoice', fixed: 75 });
    expect(x.oda).toEqual({ type: 'per_kg_minimum', perKg: 8, minimum: 800 });
    expect(x.surcharges?.map(s => [s.key, s.formula, s.optional])).toEqual([['mall_delivery', 'MAX_FLAT_PKG', true], ['handling', 'PER_BOX', true]]);
    expect(x.surcharges?.[1]).not.toHaveProperty('value2');
    expect(x.terms).not.toHaveProperty('transitDays'); // carrier zone names do not match calculator zones yet
    expect(x.terms).not.toHaveProperty('atActuals'); // empty lists dropped
    expect(x.terms?.paymentDays).toBe(15);
    expect(x.terms?.notInQuote).toEqual(['Weight doubling: charge weight will be charge in Double', 'Train rates: Ex-Delhi By Train']);
    expect(x.review).toHaveLength(1);
  });

  it('applies onto the price draft without touching other charges', () => {
    const draft = { docketCharges: 50, rovCharges: { variable: 0.2, fixed: 75 }, odaCharges: { variable: 0, fixed: 0 } };
    const next: any = withContractExtras(draft, readContractExtras(skyline));
    expect(next.rovCharges).toEqual({ variable: 0.2, fixed: 75, combine: 'max', basis: 'invoice' });
    expect(next.odaCharges).toEqual({ type: 'per_kg_minimum', perKg: 8, minimum: 800, variable: 0, fixed: 0 });
    expect(next.docketCharges).toBe(50);
    expect(next.surcharges).toHaveLength(2);
  });

  it('keeps the box size an odd-size charge starts at', () => {
    const odd = { key: 'odd_size', name: 'Odd Size charges', formula: 'MAX_FLAT_PKG', value: 700, value2: 4, optional: false, minSideCm: 182.88 };
    const [s] = readContractExtras({ pricing: { priceRate: {} }, contract: { surcharges: [odd] } }).surcharges!;
    expect(s).toMatchObject({ minSideCm: 182.88, optional: false });
  });

  it('returns nothing extra for an old-style output', () => {
    const x = readContractExtras({ pricing: { priceRate: { rovCharges: { v: 0.1, f: 0 }, odaCharges: { v: 0, f: 500 } } } });
    expect(x).toEqual({ review: [] });
    expect(describeOda({ type: 'per_kg_minimum', perKg: 8, minimum: 800 })).toBe('₹8/kg, minimum ₹800');
  });
});

describe('carrier zones mapped by the extractor', () => {
  const mapped = {
    ...skyline,
    serviceability: { N1: { servedSingles: [110001] } },
    pricing: { ...skyline.pricing, zoneRates: { N1: { N1: 99 } } },
    contract: {
      ...skyline.contract,
      service: [[110001, 'Delhi-NCR', false], [123103, 'North-2', true]],
      zoneRates: { 'Delhi-NCR': { 'Delhi-NCR': 12, 'North-2': 14 } },
      originZones: ['Delhi-NCR'],
      transitDays: { 'Delhi-NCR': '1-2', 'North-2': '2-3' },
      unzoned: { count: 5, sample: [] },
    },
  };

  it('asks for the pincode list only when a rate contract came without one', () => {
    const contractOnly = { ...skyline, contract: { ...skyline.contract, zoneRates: { 'North-1': { 'North-1': 12 } } } };
    expect(parseUtsfOutput(contractOnly).needsPincodes).toBe(true);
    // the letterhead pincode must not become a one-pincode "N1" zone
    const stray = parseUtsfOutput({ ...contractOnly, serviceability: { N1: { servedSingles: [110020] } }, pricing: { ...skyline.pricing, zoneRates: { N1: { N1: 12 } } } });
    expect([stray.zoneLabels, stray.service, stray.needsPincodes]).toEqual([[], [], true]);
    expect(parseUtsfOutput(mapped).needsPincodes).toBeFalsy();
    expect(parseUtsfOutput(skyline).needsPincodes).toBe(false); // no zone prices read: nothing to place
  });

  it('replaces the standard-zone guess with the carrier zones and their rates', () => {
    const r = parseUtsfOutput(mapped);
    expect(r.zoneLabels).toEqual(['Delhi-NCR', 'North-2']);
    expect(r.zoneMatrix).toEqual([[12, 14], [0, 0]]);
    expect(r.service).toEqual([{ pincode: 110001, zone: 'Delhi-NCR', isOda: false }, { pincode: 123103, zone: 'North-2', isOda: true }]);
    expect(r.totalPincodes).toBe(2);
  });

  it('keeps transit days and the ex-origin limit only when zones are mapped, and flags unpriced pincodes', () => {
    const x = readContractExtras(mapped);
    expect(x.originZones).toEqual(['Delhi-NCR']);
    expect(x.terms?.transitDays).toEqual({ 'Delhi-NCR': '1-2', 'North-2': '2-3' });
    expect(x.review.map(r => r.field)).toEqual(['gst', 'service area']);
    expect((withContractExtras({}, x) as any).originZones).toEqual(['Delhi-NCR']);
    expect(readContractExtras(skyline).originZones).toBeUndefined();
  });
});

describe('KYC papers are not sent for a rates read', () => {
  it('matches ID documents by name, not rate cards', async () => {
    const { isKycDocument } = await import('./standaloneUtsfExtraction');
    for (const n of ['Aadhaar & Pan.pdf', 'GST Certificate.pdf', 'cancelled_cheque.jpg', 'PAN card.png', 'kyc-docs.pdf', 'Pan India KYC.pdf']) expect(isKycDocument(n)).toBe(true);
    for (const n of ['Forus Electric.pdf', '_Pincode_List_skylinecouriercargo.csv', 'rate card 2026.xlsx', 'PHOTO-2026-12-05-13-56-23.jpg', 'company pan india rates.pdf']) expect(isKycDocument(n)).toBe(false);
  });
});

describe('COD % of invoice and weight slabs', () => {
  it('carries COD min-or-% of invoice and the weight bands (only when zones are mapped)', () => {
    const u = {
      pricing: { priceRate: { codCharges: { v: 1, f: 100, basis: 'invoice', combine: 'max' } } },
      contract: {
        service: [[110001, 'Delhi-NCR', false]], zoneRates: { 'Delhi-NCR': { 'Delhi-NCR': 12 } },
        weightSlabs: [{ fromKg: 100, zoneRates: { 'Delhi-NCR': { 'Delhi-NCR': 10 } } }],
      },
    };
    const x = readContractExtras(u);
    expect(x.cod).toEqual({ combine: 'max', basis: 'invoice', fixed: 100 });
    const next: any = withContractExtras({ codCharges: { variable: 1, fixed: 100 } }, x);
    expect(next.codCharges).toEqual({ variable: 1, fixed: 100, combine: 'max', basis: 'invoice' });
    expect(next.weightSlabs).toHaveLength(1);
    expect(readContractExtras({ ...u, contract: { ...u.contract, service: [] } }).weightSlabs).toBeUndefined();
  });
});

describe('ODA levels from a document', () => {
  const tiers = { '1': { type: 'per_kg_minimum', perKg: 3, minimum: 450 }, '2': { type: 'per_kg_minimum', perKg: 4, minimum: 1500 }, '3': { type: 'per_kg_minimum', perKg: 5, minimum: 3000 } };
  it('keeps ODA 1/2/3 and applies them to the draft', () => {
    const x = readContractExtras({ pricing: { priceRate: { odaCharges: { tiers } } } });
    expect(x.oda?.tiers).toEqual(tiers);
    expect(x.oda).toMatchObject({ type: 'per_kg_minimum', perKg: 3, minimum: 450 }); // flat = ODA 1
    expect((withContractExtras({ odaCharges: { variable: 0, fixed: 0 } } as Record<string, any>, x).odaCharges as any).tiers).toEqual(tiers);
  });
});
