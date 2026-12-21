// Small live price calculator for the charges step: origin, destination, weight, invoice, box size -> the price a shipper
// would see, with the breakdown in a pop-up. Runs the backend's own pricing engine (src/lib/chargeFormulas.js) in the
// browser, so it answers as you type with no network call. Nothing is shown as a price until the required charges exist.
import { useEffect, useMemo, useState } from 'react';
import { X } from 'lucide-react';
import { missingRequiredCharges } from './ChargesEditor';
import { useModalIframePin } from '../hooks/useModalIframePin';
import { priceLane, type LaneQuote } from '../lib/priceLane';
import type { Entry } from '../lib/chargeFormulas.js';

type Lane = { from: Entry; to: Entry; kg: number; box: number[]; boxes: number; invoice: number };
interface Props {
  priceRate: Record<string, unknown>;
  zoneRates: Record<string, Record<string, number>>;
  service: Entry[];
  lane?: Lane | null;
  zeroOk?: ReadonlySet<string>; // required charges the user answered with 0
  saved?: CalcInputs | null; // what the user typed last, kept by the parent across remounts (courier tab switch)
  onSave?: (v: CalcInputs) => void;
}
type Fields = { origin: string; dest: string; kg: string; invoice: string; boxes: string; dims: string[] };
export type CalcInputs = { draft: Fields; applied: Fields };

const inr = (n: number) => `₹${Number(n).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
const LABEL: Record<string, string> = { docketCharges: 'Docket charges', fuel: 'Fuel surcharge', gstPct: 'GST %' };
const clean = (v: string) => v.replace(/[^\d.]/g, '').replace(/^0+(?=\d)/, ''); // digits only; 007 -> 7
const muted = 'text-xs text-slate-600 dark:text-[#a9c4de]';
const field = 'mt-1 w-full rounded-lg border border-slate-300 bg-transparent px-2.5 py-1.5 text-right text-sm font-bold tabular-nums outline-none focus:border-[var(--a600,#7c3aed)] dark:border-[#1d3f5c]';

export default function RateCalculator({ priceRate, zoneRates, service, lane, zeroOk, saved, onSave }: Props) {
  const byPin = useMemo(() => new Map(service.map((e) => [String(e.pincode), e])), [service]);
  const [origin, setOrigin] = useState(saved?.draft.origin ?? String(lane?.from.pincode ?? ''));
  const [dest, setDest] = useState(saved?.draft.dest ?? String(lane?.to.pincode ?? ''));
  const [kg, setKg] = useState(saved?.draft.kg ?? String(lane?.kg ?? 100));
  const [invoice, setInvoice] = useState(saved?.draft.invoice ?? String(lane?.invoice ?? 50000));
  const [boxes, setBoxes] = useState(saved?.draft.boxes ?? String(lane?.boxes ?? 1));
  const [dims, setDims] = useState(saved?.draft.dims ?? (lane?.box ?? [50, 40, 40]).map(String));
  const draft = { origin, dest, kg, invoice, boxes, dims };
  const [applied, setApplied] = useState(saved?.applied ?? draft); // the price follows this, only updated by Check price
  useEffect(() => { onSave?.({ draft, applied }); }, [origin, dest, kg, invoice, boxes, dims, applied]); // eslint-disable-line react-hooks/exhaustive-deps -- hand inputs to the parent so they survive a courier tab switch
  const stale = JSON.stringify(draft) !== JSON.stringify(applied);
  const [open, setOpen] = useState(false);
  const pin = useModalIframePin(open); // keeps the pop-up on the visible screen inside the auto-height iframe
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    document.addEventListener('keydown', onKey);
    return () => { document.body.style.overflow = prev; document.removeEventListener('keydown', onKey); };
  }, [open]);

  const missing = missingRequiredCharges(priceRate as any, zeroOk).map((k) => LABEL[k] || k);
  const from = byPin.get(applied.origin), to = byPin.get(applied.dest);
  const n = (s: string) => parseFloat(s) || 0;
  const input = { kg: n(applied.kg), invoice: n(applied.invoice), boxes: Math.max(1, Math.round(n(applied.boxes))), box: applied.dims.map(n) as [number, number, number] };

  // The first thing that stops a price, in plain words; no price is shown until there is none.
  const why =
    missing.length ? `Price needs: ${missing.join(', ')}. Fill ${missing.length > 1 ? 'them' : 'it'} in on the left.`
    : !from ? (applied.origin.length === 6 ? `Pickup pincode ${applied.origin} is not in your pincode list.` : 'Enter a 6-digit pickup pincode.')
    : !to ? (applied.dest.length === 6 ? `Delivery pincode ${applied.dest} is not in your pincode list.` : 'Enter a 6-digit delivery pincode.')
    : from.noPickup ? `You do not pick up from ${applied.origin}.`
    : to.noDelivery ? `You do not deliver to ${applied.dest}.`
    : !(input.kg > 0) ? 'Enter the weight in kg.'
    : '';
  const result = !why && from && to ? priceLane(priceRate, zoneRates, { from, to, ...input }) : null;
  const q: LaneQuote | null = result && !('error' in result) ? result : null;
  const lines: [string, number][] = q ? [['Freight', q.freight], ['Docket', q.docket], ['FOV', q.fov], ['ODA', q.oda], ['Fuel', q.fuel], ['Other', q.other], ['GST', q.gst]] : [];
  const minApplied = q && q.billedKg > Math.max(q.volumetricKg, q.kg);

  return (
    <div className="space-y-3 rounded-2xl border border-slate-200 border-t-4 !border-t-[var(--a600,#7c3aed)] bg-white p-4 dark:border-[#1d3f5c] dark:bg-[#0b1b2b]">
      <h3 className="text-sm font-extrabold">Price calculator</h3>
      <div className="space-y-1.5">
        {([
          ['Origin pincode', origin, (v: string) => setOrigin(v), 6, 'numeric'],
          ['Destination pincode', dest, (v: string) => setDest(v), 6, 'numeric'],
          ['Weight (kg)', kg, (v: string) => setKg(v), undefined, 'decimal'],
          ['Invoice (₹)', invoice, (v: string) => setInvoice(v), undefined, 'decimal'],
          ['Number of boxes', boxes, (v: string) => setBoxes(v), undefined, 'numeric'],
        ] as const).map(([label, val, set, max, mode]) => (
          <label key={label} className={`${muted} flex items-center justify-between gap-3`}>{label}
            <input inputMode={mode} maxLength={max} value={val} onChange={(e) => set(clean(e.target.value))} className={`${field} !mt-0 !w-40`} />
          </label>
        ))}
        <div className={`${muted} flex items-center justify-between gap-3`}>
          <span>Box size L × B × H (cm)</span>
          <div className="grid w-40 grid-cols-3 gap-1">
            {['L', 'B', 'H'].map((d, i) => (
              <input key={d} aria-label={`Box ${d}`} placeholder={d} inputMode="decimal" value={dims[i]} onChange={(e) => setDims(dims.map((x, j) => (j === i ? clean(e.target.value) : x)))} className={`${field} !mt-0 !px-1`} />
            ))}
          </div>
        </div>
        <button type="button" onClick={() => setApplied(draft)} className="w-full rounded-lg border border-[var(--a600,#7c3aed)] px-3 py-1.5 text-xs font-bold text-[var(--a600,#7c3aed)] hover:bg-violet-50">Check price</button>
      </div>

      {stale && <p className="text-xs font-semibold text-amber-700">You changed the details. Press Check price to update.</p>}
      {why ? (
        <>
          <div>
            <p className={muted}>Shipper pays</p>
            <p className="text-3xl font-extrabold leading-tight text-slate-300 dark:text-white/20">—</p>
          </div>
          <p className="rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-900">{why}</p>
        </>
      ) : result && 'error' in result ? (
        <p className="rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-900">{result.error} Check the zone rates.</p>
      ) : q && (
        <>
          <div className="flex items-center justify-between gap-3">
            <p className={`${muted} whitespace-nowrap`}>Shipper pays</p>
            <p className="whitespace-nowrap text-right text-2xl font-extrabold leading-tight text-[var(--a600,#7c3aed)]">{inr(q.total)} <span className="text-sm font-semibold text-slate-600 dark:text-[#a9c4de]">{q.gst ? 'with GST' : '+ GST'}</span></p>
          </div>
          <p className={muted}>
            Billed <b>{q.billedKg} kg</b> ({minApplied ? 'your minimum weight' : q.volumetricKg > q.kg ? 'volumetric weight, higher than actual' : 'actual weight, higher than volumetric'})
          </p>
          <button type="button" onClick={() => setOpen(true)} className="text-xs font-semibold text-slate-500 underline hover:text-slate-700 dark:text-[#a9c4de]">Price breakdown</button>
        </>
      )}

      {open && q && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3 backdrop-blur-sm" style={pin}
          onMouseDown={(e) => { if (e.target === e.currentTarget) setOpen(false); }}>
          <div role="dialog" aria-modal="true" aria-label="Price breakdown" className="relative max-h-full w-full max-w-sm overflow-auto rounded-2xl bg-white p-5 shadow-2xl dark:bg-[#0b1b2b]">
            <button type="button" onClick={() => setOpen(false)} aria-label="Close" className="absolute right-3 top-3 rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-white/10"><X size={18} /></button>
            <h3 className="pr-8 text-base font-extrabold">Price breakdown</h3>
            <p className={`${muted} mb-3`}>{applied.origin} → {applied.dest} · {q.box.every((d) => d > 0) ? `${q.boxes} box${q.boxes > 1 ? 'es' : ''} of ${q.box.join('×')} cm` : 'actual weight only'} · goods {inr(q.invoice)}</p>
            <p className={`${muted} mb-3`}>Freight = {inr(q.rate)}/kg × {q.billedKg} kg (zone rate from {from?.zone} to {to?.zone}).</p>
            <div className="space-y-1.5 text-sm">
              {lines.filter(([, v]) => v).map(([k, v]) => <p key={k} className="flex justify-between border-b border-dashed border-slate-200 pb-1 dark:border-white/10"><span>{k}</span><b className="tabular-nums">{inr(v)}</b></p>)}
              <p className="flex justify-between pt-1 text-base font-extrabold"><span>Total {q.gst ? 'with GST' : '+ GST'}</span><span className="tabular-nums">{inr(q.total)}</span></p>
            </div>
            <button type="button" onClick={() => setOpen(false)} className="mt-4 w-full rounded-xl bg-[var(--a600,#7c3aed)] px-4 py-2.5 text-sm font-bold text-white">Done</button>
          </div>
        </div>
      )}
    </div>
  );
}
