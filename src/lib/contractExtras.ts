// What the AI read of a carrier document (UTSF `contract`, written by the extractor's DeepSeek step) beyond the
// plain charge boxes: "min Rs X or Y%" ROV, per-kg-with-minimum ODA, optional extras, terms and the items the
// user must confirm. The price form has no inputs for these, so they ride along in the draft unchanged and are
// saved as-is with PUT /auth/pricing (the backend schema already stores them). Shared by sign-up and Add price.

export type ReviewItem = { field: string; quote: string; reason: string };

type TypedPct = { combine?: 'max'; basis?: 'invoice' | 'freight'; fixed: number };

export interface ContractExtras {
  rov?: TypedPct;
  /** COD / to-pay "Y% of invoice, minimum Rs X". */
  cod?: TypedPct;
  topay?: TypedPct;
  /** Heavier weight bands, keyed by the same zones as the zone rates. */
  weightSlabs?: Array<{ fromKg: number; toKg?: number; zoneRates: Record<string, Record<string, number>> }>;
  oda?: {
    type: 'per_kg_minimum' | 'per_shipment'; perKg?: number; minimum?: number;
    /** ODA 1/2/3 priced differently, keyed "1".."3" (the pincode's odaTier picks one). */
    tiers?: Record<string, { type: 'per_kg_minimum'; perKg: number; minimum: number }>;
    bothEnds?: boolean;
  };
  surcharges?: Array<Record<string, unknown>>;
  terms?: Record<string, unknown>;
  originZones?: string[];
  review: ReviewItem[];
}

const FORMULAS = new Set(['FLAT', 'PER_KG', 'PER_BOX', 'MAX_FLAT_PKG']);

export function readContractExtras(utsf: any): ContractExtras {
  const pr = utsf?.pricing?.priceRate || {};
  const c = utsf?.contract || {};
  const out: ContractExtras = { review: [] };

  // Same gate as the plain boxes: a charge counts only when the extractor marked it as read from the document.
  const src = utsf?._chargeFieldsFromSource;
  const fromDoc = (k: string) => !Array.isArray(src) || src.includes(k);
  for (const [key, name] of [['rovCharges', 'rov'], ['codCharges', 'cod'], ['topayCharges', 'topay']] as const) {
    const c = fromDoc(key) ? pr[key] || {} : {};
    if (c.combine === 'max' || c.basis) {
      out[name] = { ...(c.combine === 'max' ? { combine: 'max' as const } : {}), ...(c.basis ? { basis: c.basis } : {}), fixed: Number(c.f ?? c.fixed ?? 0) };
    }
  }
  const oda = fromDoc('odaCharges') ? pr.odaCharges || {} : {};
  // ODA levels read from the document ("ODA 1: Rs 3/kg min 450, ODA 2: ..."): keep each level that has an amount.
  const tiers: NonNullable<ContractExtras['oda']>['tiers'] = {};
  for (const n of ['1', '2', '3']) {
    const t = oda.tiers?.[n];
    const perKg = Number(t?.perKg ?? t?.variable ?? 0), minimum = Number(t?.minimum ?? t?.fixed ?? 0);
    if (perKg > 0 || minimum > 0) tiers[n] = { type: 'per_kg_minimum', perKg, minimum };
  }
  const hasTiers = Object.keys(tiers).length > 0;
  if (oda.type === 'per_kg_minimum' || oda.type === 'per_shipment' || hasTiers) {
    // With levels, the flat rule is ODA 1 (what a pincode with no level pays).
    const flat = hasTiers && !(Number(oda.perKg) > 0 || Number(oda.minimum) > 0) ? tiers['1'] || Object.values(tiers)[0] : oda;
    out.oda = {
      type: hasTiers ? 'per_kg_minimum' : oda.type, perKg: Number(flat.perKg || 0), minimum: Number(flat.minimum || 0),
      ...(hasTiers ? { tiers } : {}), ...(hasTiers && oda.bothEnds === true ? { bothEnds: true } : {}),
    };
  }

  const surcharges = (Array.isArray(c.surcharges) ? c.surcharges : [])
    .filter((s: any) => s && FORMULAS.has(s.formula) && Number(s.value) > 0)
    .map((s: any, i: number) => ({
      key: (String(s.key || s.name || `extra_${i + 1}`).toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '') || `extra_${i + 1}`).slice(0, 40),
      name: String(s.name || s.key),
      formula: s.formula,
      value: Number(s.value),
      ...(s.value2 != null ? { value2: Number(s.value2) } : {}),
      ...(Number(s.minSideCm) > 0 ? { minSideCm: Number(s.minSideCm) } : {}), // odd size: billed only for a longer box
      optional: s.optional !== false,
      taxable: true,
      order: i + 1,
      ...(s.note ? { note: String(s.note) } : {}),
    }));
  if (surcharges.length) out.surcharges = surcharges;

  // Transit days and the ex-origin limit are keyed by the carrier's zone names, so they are kept only when the
  // extractor also mapped those zones to pincodes (contract.service); otherwise they would match no calculator zone.
  const mapped = Array.isArray(c.service) && c.service.length > 0;
  const { transitDays: _skip, ...terms } = c.terms || {};
  if (mapped && c.transitDays && Object.keys(c.transitDays).length) (terms as any).transitDays = c.transitDays;
  if (mapped && Array.isArray(c.originZones) && c.originZones.length) out.originZones = c.originZones.map(String);
  if (mapped && Array.isArray(c.weightSlabs) && c.weightSlabs.length) {
    out.weightSlabs = c.weightSlabs;
    out.review.push({ field: 'weight slabs', quote: c.weightSlabs.map((b: any) => `from ${b.fromKg} kg${b.toKg != null ? ` to ${b.toKg} kg` : ''}`).join('; '),
      reason: 'heavier shipments are priced at the band rates from your document (the table here shows the lightest band). Please check them.' });
  }
  if (mapped && c.unzoned?.count) out.review.push({ field: 'service area', quote: `${c.unzoned.count} pincodes in your list`, reason: 'their delivery hub is in no zone of your quotation, so they are not priced. Add them to a zone if you deliver there.' });
  const notInQuote = [...(c.unsupported || []), ...(c.outOfScope || [])].map((x: any) => `${x.what}: ${x.quote}`);
  const cleanTerms = Object.fromEntries(Object.entries({ ...terms, ...(notInQuote.length ? { notInQuote } : {}) })
    .filter(([, v]) => v != null && !(Array.isArray(v) && v.length === 0) && v !== ''));
  if (Object.keys(cleanTerms).length) out.terms = cleanTerms;

  out.review.unshift(...(Array.isArray(c.uncertain) ? c.uncertain : [])
    .filter((u: any) => u && u.field)
    .map((u: any) => ({ field: String(u.field), quote: String(u.quote || ''), reason: String(u.reason || '') })));
  return out;
}

/** Apply the extras onto an extracted price-rate draft (the shape both upload paths store for the price form). */
export function withContractExtras<T extends Record<string, any>>(draft: T, x: ContractExtras): T {
  const next: any = { ...draft };
  if (x.rov) next.rovCharges = { ...(next.rovCharges || {}), ...x.rov };
  if (x.cod) next.codCharges = { ...(next.codCharges || {}), ...x.cod };
  if (x.topay) next.topayCharges = { ...(next.topayCharges || {}), ...x.topay };
  if (x.weightSlabs) next.weightSlabs = x.weightSlabs;
  if (x.oda) next.odaCharges = { ...x.oda, variable: 0, fixed: 0 };
  if (x.surcharges) next.surcharges = x.surcharges;
  if (x.terms) next.terms = x.terms;
  if (x.originZones) next.originZones = x.originZones;
  return next;
}

export const REVIEW_STORAGE_KEY = 'transporter_extraction_review';

/** One-line text for a typed ODA charge, e.g. "₹8/kg, minimum ₹800". */
export function describeOda(oda: any): string | null {
  if (!oda || typeof oda !== 'object') return null;
  if (oda.tiers && typeof oda.tiers === 'object') {
    const parts = ['1', '2', '3'].filter((n) => oda.tiers[n]).map((n) => `ODA ${n}: ₹${oda.tiers[n].perKg}/kg, min ₹${oda.tiers[n].minimum}`);
    if (parts.length) return parts.join(' · ');
  }
  if (oda.type === 'per_kg_minimum') return `₹${oda.perKg}/kg, minimum ₹${oda.minimum}`;
  if (oda.type === 'per_shipment') return `₹${oda.minimum || oda.fixedAmount || 0} per shipment`;
  return null;
}

// ── Plain-words charges ───────────────────────────────────────────────────────
// A transporter can type a charge the way their rate card says it ("Minimum ₹75 or 0.2% of invoice value,
// whichever is higher") and we turn it into the numbers our calculator uses. Returns null when it is not clear.

export type ParsedCharge =
  | { kind: 'flat'; fixed: number }
  | { kind: 'per_kg'; perKg: number }
  | { kind: 'per_kg_min'; perKg: number; minimum: number }
  | { kind: 'pct'; pct: number; basis?: 'invoice' | 'freight' }
  | { kind: 'pct_min'; pct: number; minimum: number; basis?: 'invoice' | 'freight' };

export function parseChargeSentence(raw: string): ParsedCharge | null {
  let t = String(raw || '').toLowerCase().replace(/,/g, '');
  // Currency written after the number ("400rs", "8 rupees"), as rate cards often do.
  t = t.replace(/(\d*\.?\d+)\s*(?:rs\.?|inr|rupees?)(?![a-z])(?!\s*\d)/g, '₹$1 ');
  t = t.replace(/(\d*\.?\d+)\s*\/-/g, '₹$1').replace(/\b(?:rs\.?|inr|rupees?)\s*/g, '₹').replace(/₹\s+/g, '₹');
  t = t.replace(/(\d*\.?\d+)\s*₹/g, '₹$1');
  if (!t.trim()) return null;

  let perKg: number | null = null;
  t = t.replace(/₹?(\d*\.?\d+)\s*(?:\/|per\s*)\s*(?:kg|kgs|kilo|kilogram)s?\b/, (_m, n) => { perKg = Number(n); return ' '; });
  let pct: number | null = null;
  t = t.replace(/(\d*\.?\d+)\s*(?:%|percent|per\s*cent)/, (_m, n) => { pct = Number(n); return ' '; });
  const money = [...t.matchAll(/₹(\d*\.?\d+)/g)].map((m) => Number(m[1])).filter((n) => Number.isFinite(n));
  const basis: 'invoice' | 'freight' | undefined = /invoice|declared|goods|consignment value|cargo value|\bvalue\b/.test(raw.toLowerCase()) ? 'invoice'
    : /freight|base|basic/.test(raw.toLowerCase()) ? 'freight' : undefined;
  const bad = (n: number | null) => n != null && !(n > 0);

  if (bad(perKg) || bad(pct) || money.some((n) => !(n > 0))) return null;
  if (perKg != null) return money.length ? { kind: 'per_kg_min', perKg, minimum: Math.max(...money) } : { kind: 'per_kg', perKg };
  if (pct != null) return money.length ? { kind: 'pct_min', pct, minimum: Math.max(...money), ...(basis ? { basis } : {}) } : { kind: 'pct', pct, ...(basis ? { basis } : {}) };
  if (money.length === 1) return { kind: 'flat', fixed: money[0] };
  return null;
}

/** One line of what we understood, shown back to the user before they apply it. */
export function describeParsedCharge(p: ParsedCharge): string {
  const on = (b?: string) => (b === 'invoice' ? ' of invoice value' : b === 'freight' ? ' of freight' : '');
  switch (p.kind) {
    case 'flat': return `₹${p.fixed} per shipment`;
    case 'per_kg': return `₹${p.perKg} per kg`;
    case 'per_kg_min': return `₹${p.perKg} per kg, but not less than ₹${p.minimum}`;
    case 'pct': return `${p.pct}%${on(p.basis)}`;
    case 'pct_min': return `${p.pct}%${on(p.basis)}, but not less than ₹${p.minimum}`;
  }
}

/** "Minimum ₹75 or 0.2% of invoice value, whichever is higher" for a charge saved in the typed (document) shape. */
export function describeTypedCharge(d: any): string | null {
  if (!d || typeof d !== 'object') return null;
  const on = d.basis === 'invoice' ? ' of invoice value' : d.basis === 'freight' ? ' of freight' : '';
  if (d.combine === 'max') return `Minimum ₹${d.fixed} or ${d.variable}%${on}, whichever is higher`;
  if (d.basis && Number(d.variable) > 0) return `${d.variable}%${on}${Number(d.fixed) > 0 ? `, minimum ₹${d.fixed}` : ''}`;
  return describeOda(d);
}

// ── Review items, in the transporter's own words ─────────────────────────────
// The reader names fields the way the data is stored (priceRate.rovCharges.basis). A first-time user should see a
// plain question and what we did, not field names.
const REVIEW_PLAIN: Array<{ test: RegExp; title: string; say: (r: ReviewItem) => string }> = [
  { test: /rov|fov/i, title: 'ROV / FOV charge', say: () => 'Your document gives a percentage but does not say what it is taken on. We have taken it on the invoice value. Please check the ROV / FOV row below.' },
  { test: /gst/i, title: 'GST', say: () => 'We could not tell if your rates already include GST or if GST is added on top. Please check the GST % row below.' },
  { test: /min.?weight/i, title: 'Minimum weight', say: () => 'Your document gives different minimum weights (for example train and air). We used 25 kg for road. Please check "Min Chargeable Wt" below.' },
  { test: /service area|unzoned/i, title: 'Areas not priced', say: (r) => `${r.quote ? r.quote.replace(/^\s*/, '') + ' are' : 'Some pincodes are'} not in any zone of your rate card, so they have no price yet. Add them to a zone if you deliver there.` },
  { test: /weight slab/i, title: 'Heavier weights', say: () => 'Your document has separate rates for heavier shipments. The table below shows the lightest band. Please check the heavier ones.' },
  { test: /origin/i, title: 'Where you pick up from', say: () => 'Your document names the places you pick up from. Please check them in the "Pickup from" box on the next screen.' },
  { test: /cod/i, title: 'COD charge', say: () => 'Cash on delivery charge read from your document. Please check the amount in the table.' },
  { test: /to.?pay/i, title: 'To-pay charge', say: () => 'To-pay (freight collected at delivery) charge read from your document. Please check the amount in the table.' },
  { test: /oda/i, title: 'ODA charge', say: () => 'Please check how your out-of-delivery-area (ODA) charge is set below.' },
];

export function plainReview(r: ReviewItem): { title: string; text: string; quote: string } {
  const hit = REVIEW_PLAIN.find((p) => p.test.test(r.field));
  if (hit) return { title: hit.title, text: hit.say(r), quote: r.quote };
  const title = r.field.replace(/^priceRate\./, '').replace(/\.(percent|fixed|variable|basis)$/i, '').replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[._]+/g, ' ').trim();
  return { title: title.charAt(0).toUpperCase() + title.slice(1), text: r.reason, quote: r.quote };
}

// Points we never ask about: GST is always charged on top of the final price, and pincodes outside every zone stay unserved.
export const askableReview = <T extends { field: string }>(items: T[]) => items.filter((r) => !/gst|service area|unzoned/i.test(r.field));
