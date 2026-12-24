// ODA (Out of Delivery Area) billing picker — port of the website's Add Vendor OdaChargeTypePicker +
// ODA matrix modal (freight-compare-frontend/src/components/OdaChargeTypePicker.tsx, ChargesSection.tsx).
// readOda/writeOda use the same saved shapes as AddVendor.tsx's priceRate.odaCharges / odaMatrix, which
// freight-compare-backend/utils/chargeFormulas.js prices.
import React, { useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { useModalIframePin } from '../hooks/useModalIframePin';
import ChargeSentenceInput from './ChargeSentenceInput';
import type { ParsedCharge } from '../lib/contractExtras';

type Rate = Record<string, any>;
export type OdaType = 'per_kg' | 'per_shipment' | 'per_kg_minimum' | 'per_kg_excess' | 'matrix' | 'negotiable';
export interface Band { minKg: number | null; maxKg: number | null; charge: number }
export interface MatrixRow { minDist: number | null; maxDist: number | null; bands: Band[] }
/** One ODA level: billed as max(perKg x weight, minimum). A flat fee is perKg 0 + minimum. */
export interface OdaTier { perKg: number; minimum: number }
export interface OdaState {
  enabled: boolean; type: OdaType; custom: boolean;
  rate: number; amount: number; minimum: number; base: number; limit: number; extra: number; matrix: MatrixRow[];
  /** ODA 1 / 2 / 3 (index 0-2), each priced differently. Pincodes pick a level by their odaTier; saved as odaCharges.tiers. */
  tiers?: OdaTier[];
  /** Carrier also bills ODA at the pickup end (odaCharges.bothEnds): kept as saved, never dropped by an edit. */
  bothEnds?: boolean;
}
export const TIER_COUNT = 3;

export const ODA_OPTIONS: { type: OdaType; label: string; blurb: string }[] = [
  { type: 'per_kg', label: 'Per kg', blurb: 'Same rate for every kg.' },
  { type: 'per_shipment', label: 'Flat fee', blurb: 'One fixed amount per shipment.' },
  { type: 'per_kg_minimum', label: 'Per kg + minimum', blurb: 'Per kg, but never less than a set amount.' },
  { type: 'per_kg_excess', label: 'Fixed + extra per kg', blurb: 'Fixed up to a weight, then extra per kg.' },
  { type: 'matrix', label: 'Weight / distance slabs', blurb: 'Different amounts for different ranges.' },
  { type: 'negotiable', label: 'Negotiable', blurb: 'Decided at the time of booking.' },
];

const num = (v: unknown) => (Number.isFinite(Number(v)) ? Number(v) : 0);
const EMPTY: OdaState = { enabled: false, type: 'per_kg', custom: false, rate: 0, amount: 0, minimum: 0, base: 0, limit: 0, extra: 0, matrix: [] };
const DEFAULT_MATRIX: MatrixRow[] = [{ minDist: 0, maxDist: null, bands: [{ minKg: 0, maxKg: 100, charge: 0 }, { minKg: 100, maxKg: 500, charge: 0 }, { minKg: 500, maxKg: null, charge: 0 }] }];

const readTiers = (raw: unknown): OdaTier[] | undefined => {
  if (!raw || typeof raw !== 'object') return undefined;
  const t = raw as Rate;
  const out: OdaTier[] = [];
  for (let i = 1; i <= TIER_COUNT; i += 1) {
    const c = t[i] ?? t[String(i)];
    if (!c || typeof c !== 'object') { out.push({ perKg: 0, minimum: 0 }); continue; }
    out.push(c.type === 'per_shipment' || c.billingType === 'per_shipment'
      ? { perKg: 0, minimum: num(c.fixedAmount ?? c.fixed ?? c.minimum ?? c.variable) }
      : { perKg: num(c.perKg ?? c.variable), minimum: num(c.minimum ?? c.fixed) });
  }
  return out.some((x) => x.perKg > 0 || x.minimum > 0) ? out : undefined;
};

/** Saved odaCharges/odaMatrix → picker state. Shapes the engine bills differently than any option are `custom` (kept untouched). */
export function readOda(oda: Rate | undefined, odaMatrix: Rate | undefined): OdaState {
  const { tiers: rawTiers, bothEnds, ...flat } = oda && typeof oda === 'object' ? oda : ({} as Rate);
  const base = readFlatOda(flat, odaMatrix);
  const tiers = readTiers(rawTiers);
  if (tiers && !base.custom && base.type !== 'matrix') return { ...base, enabled: true, type: base.enabled ? base.type : 'per_kg_minimum', tiers, ...(bothEnds === true ? { bothEnds: true } : {}) };
  return bothEnds === true ? { ...base, bothEnds: true } : base;
}

function readFlatOda(oda: Rate | undefined, odaMatrix: Rate | undefined): OdaState {
  const o = oda && typeof oda === 'object' ? oda : {};
  const matrix: MatrixRow[] = Array.isArray(odaMatrix?.matrix) && odaMatrix!.matrix.length ? odaMatrix!.matrix
    : Array.isArray(o.matrix) && o.matrix.length && o.matrix[0]?.bands ? o.matrix : [];
  const bt = o.billingType || o.type;
  const fixed = num(o.fixed), variable = num(o.variable);
  if (matrix.length || bt === 'matrix') return { ...EMPTY, enabled: true, type: 'matrix', matrix };
  if (bt === 'negotiable') return { ...EMPTY, enabled: true, type: 'negotiable' };
  if (bt === 'per_kg_excess') return { ...EMPTY, enabled: true, type: 'per_kg_excess', base: num(o.fixedAmount ?? fixed), limit: num(o.thresholdWeight), extra: num(o.variableRange ?? variable) };
  if (o.type === 'per_kg_minimum') return { ...EMPTY, enabled: true, type: 'per_kg_minimum', rate: num(o.perKg), minimum: num(o.minimum) };
  if (o.type === 'per_shipment' || bt === 'per_shipment') return { ...EMPTY, enabled: true, type: 'per_shipment', amount: fixed || num(o.minimum) || variable };
  if (fixed === 0 && variable === 0 && !(num(o.perKg) > 0)) return EMPTY;
  // Legacy shapes: only the two the engine bills like an option can be shown as one.
  if ((o.mode && o.mode !== 'legacy') || num(o.thresholdWeight) > 0) return { ...EMPTY, enabled: true, custom: true };
  if (bt === 'per_kg' && fixed === 0) return { ...EMPTY, enabled: true, type: 'per_kg', rate: num(o.perKg) || variable };
  if (variable === 0) return { ...EMPTY, enabled: true, type: 'per_shipment', amount: fixed }; // engine: flat
  return { ...EMPTY, enabled: true, custom: true };
}

/** Picker state → { odaCharges, odaMatrix }, same shapes as Add Vendor saves. */
export function writeOda(s: OdaState): { odaCharges: Rate; odaMatrix: Rate } {
  const w = writeFlatOda(s);
  const extra: Rate = {};
  if (s.enabled && s.tiers && !s.custom) {
    // Levels: the flat rule becomes ODA 1 (what a pincode with no level pays); every level is per kg with a minimum.
    const t = s.tiers;
    const tier = (x: OdaTier) => ({ type: 'per_kg_minimum', perKg: x.perKg, minimum: x.minimum });
    Object.assign(extra, { type: 'per_kg_minimum', billingType: 'per_kg_minimum', perKg: t[0].perKg, minimum: t[0].minimum, variable: t[0].perKg, fixed: t[0].minimum,
      tiers: Object.fromEntries(t.map((x, i) => [String(i + 1), tier(x)])) });
  }
  if (s.enabled && s.bothEnds) extra.bothEnds = true;
  return Object.keys(extra).length ? { odaCharges: { ...w.odaCharges, ...extra }, odaMatrix: s.tiers ? { type: 'distance_weight_matrix', matrix: [] } : w.odaMatrix } : w;
}

function writeFlatOda(s: OdaState): { odaCharges: Rate; odaMatrix: Rate } {
  const noMatrix = { type: 'distance_weight_matrix', matrix: [] };
  const base = { mode: 'legacy', matrix: [] as MatrixRow[] };
  if (!s.enabled) return { odaCharges: { ...base, fixed: 0, variable: 0, perKg: 0, minimum: 0, type: 'per_kg', billingType: 'per_kg' }, odaMatrix: noMatrix };
  switch (s.type) {
    case 'per_kg': return { odaCharges: { ...base, fixed: 0, variable: s.rate, perKg: s.rate, minimum: 0, type: 'legacy', billingType: 'per_kg' }, odaMatrix: noMatrix };
    case 'per_shipment': return { odaCharges: { ...base, fixed: s.amount, variable: 0, perKg: 0, minimum: s.amount, type: 'per_shipment', billingType: 'per_shipment' }, odaMatrix: noMatrix };
    case 'per_kg_minimum': return { odaCharges: { ...base, fixed: s.minimum, variable: s.rate, perKg: s.rate, minimum: s.minimum, type: 'per_kg_minimum', billingType: 'per_kg_minimum' }, odaMatrix: noMatrix };
    case 'per_kg_excess': return { odaCharges: { ...base, fixed: s.base, variable: s.extra, fixedAmount: s.base, thresholdWeight: s.limit, variableRange: s.extra, type: 'per_kg_excess', billingType: 'per_kg_excess' }, odaMatrix: noMatrix };
    case 'negotiable': return { odaCharges: { ...base, fixed: 0, variable: 0, type: 'negotiable', billingType: 'negotiable', note: 'Negotiable' }, odaMatrix: noMatrix };
    case 'matrix': return {
      odaCharges: { ...base, fixed: 0, variable: 0, type: 'distance_weight_matrix', billingType: 'matrix', matrixType: '2d', matrix: s.matrix },
      odaMatrix: { type: 'distance_weight_matrix', matrix: s.matrix },
    };
  }
}

/** A level the carrier charges nothing for is never shown. */
const charged = (t: OdaTier) => t.perKg > 0 || t.minimum > 0;
/** Billed as whichever is higher, so it reads "rate OR min". */
const rateOrMin = (perKg: number, minimum: number) => (perKg > 0 ? `₹${perKg}/kg${minimum > 0 ? ` OR min ₹${minimum}` : ''}` : `₹${minimum} flat`);

export function odaSummary(s: OdaState): string {
  if (s.custom) return 'Custom setup';
  if (!s.enabled) return 'No';
  if (s.tiers) return s.tiers.flatMap((t, i) => (charged(t) ? [`ODA ${i + 1}: ${rateOrMin(t.perKg, t.minimum)}`] : [])).join(' · ');
  switch (s.type) {
    case 'per_kg': return `₹${s.rate}/kg`;
    case 'per_shipment': return `₹${s.amount} flat`;
    case 'per_kg_minimum': return rateOrMin(s.rate, s.minimum);
    case 'per_kg_excess': return `₹${s.base} up to ${s.limit} kg, then ₹${s.extra}/kg`;
    case 'matrix': return `${s.matrix.length} distance row${s.matrix.length === 1 ? '' : 's'}`;
    case 'negotiable': return 'Negotiable';
  }
}

const FIELD_MAX = 5000;
const inputCls = 'h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm outline-none transition focus:border-blue-400 focus:ring-1 focus:ring-blue-100 dark:border-[#1d3f5c] dark:bg-[#0b1d2e] dark:text-white [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none';
const toNum = (raw: string, max = FIELD_MAX): number | null => {
  const d = raw.replace(/[^0-9.]/g, '');
  if (d === '') return null;
  const n = parseFloat(d);
  return Number.isNaN(n) ? null : Math.min(n, max);
};
const noSign = (e: React.KeyboardEvent) => { if (['e', 'E', '+', '-'].includes(e.key)) e.preventDefault(); };

const Field: React.FC<{ label: string; hint?: string; unit: string; value: number; onChange: (v: number) => void; autoFocus?: boolean }> = ({ label, hint, unit, value, onChange, autoFocus }) => (
  <div className="min-w-[120px] flex-1">
    <label className="mb-1 block text-[10px] font-semibold uppercase tracking-wide text-slate-500">{label}</label>
    <div className="relative">
      <input type="number" min={0} max={FIELD_MAX} placeholder="0" autoFocus={autoFocus} value={value || ''} onKeyDown={noSign}
        onChange={(e) => onChange(toNum(e.target.value) ?? 0)} className={`${inputCls} pr-12`} />
      <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[10px] font-bold text-slate-400">{unit}</span>
    </div>
    {hint && <p className="mt-1 text-[10px] leading-snug text-slate-400">{hint}</p>}
  </div>
);

const Modal: React.FC<{ title: string; sub: string; onClose: () => void; wide?: boolean; children: React.ReactNode; footer: React.ReactNode }> = ({ title, sub, onClose, wide, children, footer }) => {
  const pin = useModalIframePin(true);
  return createPortal(
    <div className="fixed inset-0 z-[200] flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-sm" style={pin} onClick={onClose}>
      <div role="dialog" aria-label={title} onClick={(e) => e.stopPropagation()} onKeyDown={(e) => { if (e.key === 'Escape') onClose(); }}
        className={`flex max-h-full w-full flex-col overflow-hidden rounded-2xl bg-white shadow-2xl dark:bg-[#0d2438] ${wide ? 'max-w-4xl' : 'max-w-[480px]'}`}>
        <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-5 py-3.5 dark:border-[#1d3f5c] dark:bg-white/5">
          <div>
            <h3 className="text-sm font-bold text-slate-800 dark:text-white">{title}</h3>
            <p className="mt-0.5 text-[11px] text-slate-500">{sub}</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="shrink-0 rounded-full p-1.5 text-slate-400 hover:bg-slate-200/50 hover:text-slate-600"><X size={16} /></button>
        </div>
        <div className="flex-1 overflow-y-auto p-3">{children}</div>
        <div className="flex items-center justify-end gap-2 border-t border-slate-200 bg-slate-50 px-4 py-3 dark:border-[#1d3f5c] dark:bg-white/5">{footer}</div>
      </div>
    </div>,
    document.body,
  );
};

const Or = () => <span className="pb-2.5 text-[11px] font-bold text-slate-400">OR</span>;

const doneBtn = 'rounded-lg bg-blue-600 px-4 py-2 text-xs font-bold text-white hover:bg-blue-700';

// Distance × weight slab table (rows = distance ranges, columns = weight ranges), as in Add Vendor.
const MatrixEditor: React.FC<{ value: MatrixRow[]; onChange: (m: MatrixRow[]) => void }> = ({ value, onChange }) => {
  const m = value.length ? value : DEFAULT_MATRIX;
  const cols = m[0]?.bands || [];
  const setCol = (ci: number, patch: Partial<Band>) => onChange(m.map((r) => ({ ...r, bands: r.bands.map((b, i) => (i === ci ? { ...b, ...patch } : b)) })));
  const setRow = (ri: number, patch: Partial<MatrixRow>) => onChange(m.map((r, i) => (i === ri ? { ...r, ...patch } : r)));
  const setCell = (ri: number, ci: number, charge: number) => onChange(m.map((r, i) => (i === ri ? { ...r, bands: r.bands.map((b, j) => (j === ci ? { ...b, charge } : b)) } : r)));
  const small = 'w-14 rounded border border-slate-200 bg-white p-1 text-center text-[11px] font-medium outline-none focus:border-blue-400 dark:border-[#1d3f5c] dark:bg-[#0b1d2e] dark:text-white';
  const range = (min: number | null, max: number | null, onMin: (v: number | null) => void, onMax: (v: number | null) => void) => (
    <div className="flex items-center justify-center gap-1">
      <input type="number" className={small} placeholder="Min" value={min ?? ''} onKeyDown={noSign} onChange={(e) => onMin(toNum(e.target.value, 100000))} />
      <span className="text-[10px] text-slate-400">-</span>
      <input type="number" className={small} placeholder="Max" value={max ?? ''} onKeyDown={noSign} onChange={(e) => onMax(toNum(e.target.value, 100000))} />
    </div>
  );
  return (
    <div className="p-3">
      <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-[#1d3f5c]">
        <table className="w-full min-w-[600px] border-collapse text-center">
          <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:border-[#1d3f5c] dark:bg-white/5">
            <tr>
              <th className="w-[160px] border-r border-slate-200 px-2 py-3 dark:border-[#1d3f5c]">Distance (KM) \ Weight (KG)</th>
              {cols.map((b, ci) => (
                <th key={ci} className="relative min-w-[120px] border-r border-slate-200 px-2 py-2 dark:border-[#1d3f5c]">
                  {range(b.minKg, b.maxKg, (v) => setCol(ci, { minKg: v }), (v) => setCol(ci, { maxKg: v }))}
                  {cols.length > 1 && <button type="button" title="Remove weight column" onClick={() => onChange(m.map((r) => ({ ...r, bands: r.bands.filter((_, i) => i !== ci) })))} className="absolute right-1 top-1 text-[10px] font-bold text-red-400 hover:text-red-600">✕</button>}
                </th>
              ))}
              <th className="w-[90px] px-2 py-2">
                <button type="button" onClick={() => onChange(m.map((r) => ({ ...r, bands: [...r.bands, { minKg: null, maxKg: null, charge: 0 }] })))} className="rounded border border-blue-200 bg-blue-50 px-2 py-1.5 text-[10px] font-bold uppercase tracking-wider text-blue-600 hover:bg-blue-100">+ Col</button>
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-[#1d3f5c]">
            {m.map((r, ri) => (
              <tr key={ri}>
                <td className="border-r border-slate-200 p-2 dark:border-[#1d3f5c]">{range(r.minDist, r.maxDist, (v) => setRow(ri, { minDist: v }), (v) => setRow(ri, { maxDist: v }))}</td>
                {r.bands.map((b, ci) => (
                  <td key={ci} className="border-r border-slate-100 p-2 dark:border-[#1d3f5c]">
                    <input type="number" placeholder="₹" value={b.charge || ''} onKeyDown={noSign} onChange={(e) => setCell(ri, ci, toNum(e.target.value) ?? 0)}
                      aria-label={`Charge for ${r.minDist ?? 0}-${r.maxDist ?? '∞'} km, ${b.minKg ?? 0}-${b.maxKg ?? '∞'} kg`}
                      className="w-full rounded bg-slate-50 p-1.5 text-center text-[12px] font-bold text-slate-700 outline-none focus:bg-white focus:ring-1 focus:ring-blue-400 dark:bg-white/5 dark:text-white" />
                  </td>
                ))}
                <td className="p-2">{m.length > 1 && <button type="button" onClick={() => onChange(m.filter((_, i) => i !== ri))} className="text-[10px] font-bold text-red-400 hover:text-red-600">✕ Row</button>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="mt-3 text-center">
        <button type="button" onClick={() => onChange([...m, { minDist: null, maxDist: null, bands: cols.map((b) => ({ minKg: b.minKg, maxKg: b.maxKg, charge: 0 })) }])}
          className="rounded-lg border border-blue-200 bg-blue-50 px-4 py-2 text-[11px] font-bold uppercase tracking-wider text-blue-600 hover:bg-blue-100">+ Add Distance Row</button>
      </div>
      <p className="mt-2 text-center text-[11px] text-slate-400">Leave Max empty for "and above". Distance is from your pickup to the delivery pincode.</p>
    </div>
  );
};

/** The ODA row's Yes/No + edit button, with Add Vendor's billing-type popup and slab-table modal. */
const OdaPicker: React.FC<{ state: OdaState; onChange: (s: OdaState) => void; onSentence?: (p: ParsedCharge) => void }> = ({ state: saved, onChange, onSentence }) => {
  const [open, setOpen] = useState(false);
  const [typing, setTyping] = useState(false);
  const [matrixOpen, setMatrixOpen] = useState(false);
  // What the user is editing. Saved data can't tell "Yes, amount not typed yet" from "No" (both are all zeros),
  // so once the user touches the picker, it works from its own copy instead of re-reading the saved shape.
  const [draft, setDraft] = useState<OdaState | null>(null);
  // The levels (and 'both ends') the user had before unticking 'Different rates for ODA 1, 2 and 3': ticking it again brings them back instead of copying ODA 1 into all three.
  const keptLevels = useRef<{ tiers?: OdaTier[]; bothEnds?: boolean }>({});
  const state = draft ?? saved;
  const set = (patch: Partial<OdaState>) => { const next = { ...state, custom: false, ...patch }; setDraft(next); onChange(next); };
  // ODA levels with a row in the popup: the ones charged when it was opened, plus the ones added since.
  const [levels, setLevels] = useState<number[]>([]);
  const openPopup = () => { setLevels((state.tiers ?? []).flatMap((t, i) => (charged(t) ? [i] : []))); setOpen(true); };
  const rows = levels.length ? levels : [0, 1, 2];
  const view = () => (state.type === 'matrix' && !state.custom ? setMatrixOpen(true) : openPopup());
  const pick = (type: OdaType) => set({ type, enabled: true, matrix: type === 'matrix' && !state.matrix.length ? DEFAULT_MATRIX : state.matrix });

  return (
    <>
      <div className="flex items-center justify-end gap-1.5">
        <select aria-label="ODA charged" value={state.enabled ? 'yes' : 'no'}
          onChange={(e) => { if (e.target.value === 'yes') { set({ enabled: true }); openPopup(); } else set({ enabled: false }); }}
          className="h-[30px] w-20 rounded border border-slate-200 bg-white px-1 text-xs font-semibold text-slate-700 shadow-sm focus:outline-none focus:ring-1 focus:ring-blue-400 dark:border-[#1d3f5c] dark:bg-[#0b1d2e] dark:text-white">
          <option value="no">No</option>
          <option value="yes">Yes</option>
        </select>
        {state.enabled && <button type="button" onClick={view} className="text-xs font-semibold text-blue-600 hover:underline">View</button>}
      </div>

      {open && (
        <Modal title="How do you charge ODA?" sub="ODA = pincodes outside your normal delivery area." onClose={() => { setOpen(false); setTyping(false); }}
          footer={<button type="button" onClick={() => setOpen(false)} className={doneBtn}>Done</button>}>
          {onSentence && (typing ? (
            <div className="mb-2">
              <ChargeSentenceInput example="₹8 per kg, minimum ₹800" onApply={(p) => { onSentence(p); setTyping(false); setOpen(false); }} />
            </div>
          ) : (
            <button type="button" onClick={() => setTyping(true)} className="mb-2 text-[12px] font-semibold text-indigo-600 hover:underline">Type it in words instead</button>
          ))}
          {/* Six choices as a 2-column grid; the chosen one's fields open in ONE panel below. Nothing stacks, so it fits without scrolling. */}
          <div role="radiogroup" aria-label="ODA charge type" className="grid grid-cols-2 gap-1.5">
            {ODA_OPTIONS.map((opt) => {
              const active = !state.custom && state.type === opt.type;
              return (
                <button key={opt.type} type="button" role="radio" aria-checked={active} onClick={() => pick(opt.type)}
                  className={`flex items-center gap-2 rounded-lg border px-2.5 py-2 text-left text-[13px] font-semibold transition-colors ${active ? 'border-blue-400 bg-blue-50/70 text-blue-800 dark:bg-white/5 dark:text-blue-300' : 'border-slate-200 text-slate-700 hover:border-slate-300 dark:border-[#1d3f5c] dark:text-white'}`}>
                  <span className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-full border-2 ${active ? 'border-blue-500' : 'border-slate-300'}`}>{active && <span className="h-2 w-2 rounded-full bg-blue-500" />}</span>
                  {opt.label}
                </button>
              );
            })}
          </div>
          {!state.custom && state.type !== 'matrix' && state.type !== 'negotiable' && (
            <div className="mt-3 rounded-xl border border-violet-200 bg-violet-50/40 p-3 dark:border-[#1d3f5c] dark:bg-white/5">
              <label className="flex cursor-pointer items-center gap-2 text-[13px] font-semibold text-slate-800 dark:text-white">
                <input type="checkbox" className="h-4 w-4 accent-violet-600" checked={!!state.tiers}
                  onChange={(e) => {
                    if (e.target.checked) {
                      setLevels([]);
                      const k = keptLevels.current;
                      set({ type: 'per_kg_minimum', tiers: k.tiers ?? [0, 1, 2].map(() => ({ perKg: state.rate || 0, minimum: state.minimum || state.amount || 0 })), ...(k.bothEnds ? { bothEnds: true } : {}) });
                    } else {
                      keptLevels.current = { tiers: state.tiers, bothEnds: state.bothEnds };
                      set({ tiers: undefined, bothEnds: undefined });
                    }
                  }} />
                Different rates for ODA 1, ODA 2 and ODA 3
              </label>
              {state.tiers && (
                <div className="mt-2 space-y-2">
                  <p className="text-[12px] text-slate-500">Each pincode in your list says which level it is. A pincode with no level pays ODA 1. The higher of rate and minimum is billed. Flat fee? Put 0 in per kg.</p>
                  {state.tiers.map((t, i) => rows.includes(i) && (
                    <div key={i} className="flex flex-wrap items-end gap-2">
                      <span className="w-14 pb-2 text-[12px] font-extrabold text-violet-700">ODA {i + 1}</span>
                      <Field label="Rate" unit="₹/KG" value={t.perKg} onChange={(perKg) => set({ tiers: state.tiers!.map((x, j) => (j === i ? { ...x, perKg } : x)) })} />
                      <Or />
                      <Field label="Minimum" unit="₹" value={t.minimum} onChange={(minimum) => set({ tiers: state.tiers!.map((x, j) => (j === i ? { ...x, minimum } : x)) })} />
                    </div>
                  ))}
                  {[0, 1, 2].filter((i) => !rows.includes(i)).map((i) => (
                    <button key={i} type="button" onClick={() => setLevels([...rows, i].sort())} className="mr-3 text-[12px] font-semibold text-violet-700 hover:underline">+ Add ODA {i + 1}</button>
                  ))}
                </div>
              )}
            </div>
          )}
          {(() => {
            const opt = ODA_OPTIONS.find((o) => !state.custom && state.type === o.type);
            if (!opt || state.tiers) return null;
            return (
              <div className="mt-3 rounded-xl border border-blue-200 bg-blue-50/40 p-3 dark:border-[#1d3f5c] dark:bg-white/5">
                <p className="mb-2 text-[12px] text-slate-500">{opt.blurb}</p>
                <div className="flex flex-wrap gap-2">
                  {opt.type === 'per_kg' && <Field label="Rate" unit="₹/KG" value={state.rate} onChange={(rate) => set({ rate })} autoFocus />}
                  {opt.type === 'per_shipment' && <Field label="Flat Amount" unit="₹" value={state.amount} onChange={(amount) => set({ amount })} autoFocus />}
                  {opt.type === 'per_kg_minimum' && <>
                    <Field label="Rate" unit="₹/KG" value={state.rate} onChange={(rate) => set({ rate })} autoFocus />
                    <div className="self-end"><Or /></div>
                    <Field label="Minimum" unit="₹" value={state.minimum} onChange={(minimum) => set({ minimum })} />
                  </>}
                  {opt.type === 'per_kg_excess' && <>
                    <Field label="Fixed amount" unit="₹" value={state.base} onChange={(b) => set({ base: b })} autoFocus />
                    <Field label="Up to weight" unit="KG" value={state.limit} onChange={(limit) => set({ limit })} />
                    <Field label="Extra per kg" unit="₹/KG" value={state.extra} onChange={(extra) => set({ extra })} />
                  </>}
                  {opt.type === 'matrix' && (
                    <button type="button" onClick={() => { setOpen(false); setMatrixOpen(true); }} className="rounded-lg border border-blue-200 bg-white px-3 py-1.5 text-[12px] font-bold text-blue-700 hover:bg-blue-50">
                      {state.matrix.length ? `Edit slab table (${state.matrix.length} row${state.matrix.length === 1 ? '' : 's'}) →` : 'Set up slab table →'}
                    </button>
                  )}
                  {opt.type === 'negotiable' && <p className="text-[12px] text-slate-500">No amount needed. Shippers see "Negotiable".</p>}
                </div>
              </div>
            );
          })()}
        </Modal>
      )}

      {matrixOpen && (
        <Modal wide title="ODA Matrix Configuration" sub="Configure distance and weight bands for Out of Delivery Area charges." onClose={() => setMatrixOpen(false)}
          footer={<>
            <button type="button" onClick={() => { setMatrixOpen(false); openPopup(); }} className="mr-auto text-xs font-semibold text-blue-600 hover:underline">Change charge type</button>
            <button type="button" onClick={() => setMatrixOpen(false)} className={doneBtn}>Done</button>
          </>}>
          <MatrixEditor value={state.matrix} onChange={(matrix) => set({ type: 'matrix', enabled: true, matrix })} />
        </Modal>
      )}
    </>
  );
};

export default OdaPicker;
