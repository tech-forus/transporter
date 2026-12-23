// The one check before shippers see the prices: two everyday shipments, then the rates and charges, each editable in place.
import React, { useEffect, useRef, useState } from 'react';
import toast from 'react-hot-toast';
import http from '../lib/http';
import { JOB_URL, type JobPartner, type JobReview } from './job';
import { bottomBar, card, field, muted, primary } from './Questions';

const rs = (n: number) => `₹${Math.ceil(n || 0).toLocaleString('en-IN')}`;
const CHARGES: [string, string, string][] = [['fuel', 'Fuel surcharge', '%'], ['docketCharges', 'Docket charge', '₹'], ['minWeight', 'Minimum weight', 'kg'], ['minCharges', 'Minimum freight', '₹'], ['divisor', 'Volume divisor (cm)', '÷']];
const MANY = 40; // more different rates than anyone checks one by one on a phone
type Edits = Record<string, { priceRate?: Record<string, number>; zoneRates?: Record<string, Record<string, number>> }>;

const Row: React.FC<{ label: string; unit: string; value: number; bad: boolean; onChange: (v: string) => void }> = ({ label, unit, value, bad, onChange }) => {
  const [text, setText] = useState(String(value ?? ''));
  return (
    <li className="flex items-center justify-between gap-3 py-1.5">
      <label className="flex w-full items-center justify-between gap-3 text-sm font-medium text-slate-800 dark:text-slate-100"><span className="min-w-0">{label}</span>
        <span className="flex shrink-0 items-center gap-1.5"><span className={muted}>{unit}</span>
          <input inputMode="decimal" className={`${field} !w-24 text-right ${bad ? '!border-rose-500' : ''}`} value={text} onChange={(e) => { const v = e.target.value.replace(/[^\d.]/g, ''); setText(v); onChange(v); }} /></span></label>
    </li>
  );
};

const Review: React.FC<{ review: JobReview; onLive: () => void; onRestart: () => void }> = ({ review, onLive, onRestart }) => {
  const [shown, setShown] = useState(review);
  const [sel, setSel] = useState(0);
  const [edits, setEdits] = useState<Edits>({});
  const [bad, setBad] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [origin, setOrigin] = useState<Record<number, string>>({});
  const p: JobPartner = review.partners[sel];
  const quotes = shown.partners[sel]?.quotes || [];
  const from = origin[sel] || Object.keys(p.zoneRates)[0];
  const cols = Object.entries(p.zoneRates[from] || {});
  const tag = (k: string) => `${sel}|${k}`;

  // New sample prices from the server after a change, so the price shown is always the engine's own.
  const seq = useRef(0);
  useEffect(() => {
    if (!Object.keys(edits).length || bad.length) return;
    const mine = ++seq.current;
    const t = setTimeout(() => http.post(`${JOB_URL}/preview`, { edits }).then(({ data }) => { if (mine === seq.current) setShown(data.review); }).catch(() => {}), 600);
    return () => clearTimeout(t);
  }, [edits, bad]);

  const change = (key: string, text: string, zeroOk: boolean, put: (e: Edits[string], v: number) => Edits[string]) => {
    const v = Number(text), ok = text.trim() !== '' && Number.isFinite(v) && (zeroOk ? v >= 0 : v > 0);
    setBad((b) => (ok ? b.filter((x) => x !== tag(key)) : [...b.filter((x) => x !== tag(key)), tag(key)]));
    if (ok) setEdits((e) => ({ ...e, [sel]: put(e[sel] || {}, v) }));
  };
  const confirm = async () => {
    if (bad.length) { setSel(Number(bad[0].split('|')[0])); toast.error('Fill in the red box first.'); return; }
    setBusy(true);
    try { await http.post(`${JOB_URL}/confirm`, { confirmed: true, edits }, { timeout: 90000 }); onLive(); }
    catch (e: any) { toast.error(e?.response?.data?.message || 'Could not save. Please try again.'); setBusy(false); }
  };

  return (
    <div className="space-y-3 pb-24">
      <div>
        <h1 className="text-xl font-extrabold text-slate-900 dark:text-white">Is this your price?</h1>
        <p className={`${muted} mt-0.5`}>100 kg in 4 boxes, ₹50,000 invoice. Shippers will see these prices.</p>
      </div>
      {review.partners.length > 1 && (
        <div className="-mx-4 flex gap-2 overflow-x-auto px-4" role="tablist">
          {review.partners.map((x, i) => <button key={x.name} type="button" role="tab" aria-selected={i === sel} onClick={() => setSel(i)}
            className={`min-h-[40px] shrink-0 rounded-full border px-4 text-sm font-semibold ${i === sel ? 'border-amber-400 bg-amber-400 text-slate-900 dark:text-stone-900' : 'border-slate-300 text-slate-700 dark:border-[#2a5273] dark:text-slate-200'}`}>{x.name}</button>)}
        </div>
      )}
      <section className={`${card} !p-0`}>
        {quotes.map((q, i) => (
          <details key={q.title} className={`group px-4 py-3 ${i ? 'border-t border-slate-100 dark:border-white/10' : ''}`}>
            <summary className="flex cursor-pointer list-none items-center justify-between gap-3">
              <span className="min-w-0"><span className="block text-[15px] font-bold text-slate-900 dark:text-white">{q.title}</span><span className={muted}>{q.error ? 'No rate for this lane' : `₹${q.rate}/kg · see how`}</span></span>
              {!q.error && <span className="shrink-0 text-xl font-extrabold tabular-nums text-slate-900 dark:text-white">{rs(q.total)}</span>}
            </summary>
            {!q.error && (
              <dl className={`${muted} mt-2 grid grid-cols-2 gap-y-1`}>
                {([[`Freight (${Math.round(q.billedKg)} kg)`, q.freight], ['Docket', q.docket], ['FOV', q.fov], ['ODA', q.oda], ['Fuel', q.fuel], ['Other', q.other], ['GST', q.gst]] as [string, number][]).filter(([, v]) => v > 0)
                  .map(([k, v]) => <React.Fragment key={k}><dt>{k}</dt><dd className="text-right tabular-nums">{rs(v)}</dd></React.Fragment>)}
              </dl>
            )}
          </details>
        ))}
        <p className={`${muted} border-t border-slate-100 px-4 py-2.5 dark:border-white/10`}>You deliver to {p.pincodes.toLocaleString('en-IN')} pincodes.{p.coverage?.notPincodes ? ` We left out ${p.coverage.notPincodes.toLocaleString('en-IN')} numbers in your list that are not real pincodes.` : ''}</p>
      </section>

      <section className={card} key={`r${sel}${from}`}>
        <div className="flex items-center justify-between gap-3"><h2 className="text-[15px] font-bold text-slate-900 dark:text-white">Rates per kg</h2>
          {Object.keys(p.zoneRates).length > 1 ? <select aria-label="Pickup zone" className={`${field} !w-auto !text-sm`} value={from} onChange={(e) => setOrigin((o) => ({ ...o, [sel]: e.target.value }))}>{Object.keys(p.zoneRates).map((z) => <option key={z} value={z}>From {z}</option>)}</select>
            : <span className={muted}>From {from}</span>}</div>
        {cols.length > MANY ? <p className={`${muted} mt-1`}>{cols.length} different rates, read straight from your list.</p> : (
          <ul className="mt-1">{cols.map(([z, v]) => <Row key={z} label={z} unit="₹" value={edits[sel]?.zoneRates?.[from]?.[z] ?? v} bad={bad.includes(tag(`${from}|${z}`))}
            onChange={(t) => change(`${from}|${z}`, t, false, (e, n) => ({ ...e, zoneRates: { ...e.zoneRates, [from]: { ...e.zoneRates?.[from], [z]: n } } }))} />)}</ul>)}
      </section>
      <section className={card} key={`c${sel}`}>
        <h2 className="text-[15px] font-bold text-slate-900 dark:text-white">Charges</h2>
        <ul className="mt-1">{CHARGES.map(([k, label, unit]) => <Row key={k} label={label} unit={unit} value={edits[sel]?.priceRate?.[k] ?? p.priceRate[k] ?? 0} bad={bad.includes(tag(k))}
          onChange={(t) => change(k, t, k !== 'divisor', (e, n) => ({ ...e, priceRate: { ...e.priceRate, [k]: n } }))} />)}</ul>
      </section>
      {review.notPriced.length > 0 && <section className={card}><h2 className="text-[15px] font-bold text-slate-900 dark:text-white">Not in your price yet</h2>
        <p className={`${muted} mt-1`}>We can't work these out automatically, so settle them with the shipper:</p><ul className={`${muted} mt-1 list-disc pl-5`}>{review.notPriced.map((x) => <li key={x}>{x}</li>)}</ul></section>}
      {review.ignored.length > 0 && <section className={card}><h2 className="text-[15px] font-bold text-slate-900 dark:text-white">Files we did not use</h2>
        <p className={`${muted} mt-1 break-words`}>{review.ignored.join(', ')}. We found no rates or pincodes in {review.ignored.length > 1 ? 'them' : 'it'}.</p></section>}
      <button type="button" className={`${muted} w-full py-2 underline`} onClick={onRestart}>These are not my rates. Send other files</button>
      <div className={bottomBar}><button type="button" className={primary} disabled={busy} onClick={confirm}>{busy ? 'Saving your rates' : 'Yes, show my rates to shippers'}</button></div>
    </div>
  );
};
export default Review;
