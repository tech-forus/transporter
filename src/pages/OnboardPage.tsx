// Guided onboarding: add the rate quotation and pincode lists, answer only what could not be read (one tap each),
// check a sample price, save. The questions come from the generator (src/onboard.py) through /api/utsf-generator/onboard.
// Saving reuses the normal routes: own list -> /price/me, a courier's list -> a partner under Add Transporter.
import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import axios from 'axios';
import toast from 'react-hot-toast';
import { AlertTriangle, ArrowLeft, Check, FileUp, Maximize2, X } from 'lucide-react';
import { useModalIframePin } from '../hooks/useModalIframePin';
import { MAX_UPLOAD_FILES, MAX_FILE_SIZE } from '../lib/standaloneUtsfExtraction';
import { API_BASE_URL } from '../config/apiConfig';
import TruckProgressAnimation from '../components/TruckProgressAnimation';
import ChargesEditor, { missingRequiredCharges } from '../components/ChargesEditor';
import RateCalculator, { type CalcInputs } from '../components/RateCalculator';
import TimeField from '../components/TimeField';
import ReversePickupToggle from '../components/ReversePickupToggle';

axios.defaults.withCredentials = true;

export interface Question {
  id: string; title: string; help?: string | null; options: string[]; typed: boolean; error?: string | null;
  table?: { head: string[]; rows: (string | number)[][] } | null;
}
export interface Quote {
  lane: string; error?: string; kg: number; boxes: number; box: number[]; invoice: number; billedKg: number; rate: number;
  freight: number; docket: number; fov: number; oda: number; fuel: number; other: number; gst: number; total: number;
}
export interface Partner {
  lineId?: string; // set when reviewing saved rates: the courier line already exists
  name: string; courier: string; contract?: string; values: (string | number)[][]; assumed: { id: string; text: string }[];
  priceRate: Record<string, unknown>; zoneRates: Record<string, unknown>; service: unknown[];
  oda: Record<string, number>; noPickup: number; noDelivery: number; quote: Quote | null; lane?: Record<string, unknown>; derived?: { zone: string; label: string; how: string }[];
}
export interface Result { partners: Partner[]; notPriced: string[]; ignored: string[] }
type Answers = Record<string, number | string>;

const CARD = 'rounded-2xl border border-slate-200 dark:border-[#1d3f5c] bg-white dark:bg-[#0b1b2b] p-4 sm:p-5';
const primary = 'w-full rounded-xl bg-[var(--a600,#7c3aed)] px-4 py-3 text-sm font-bold text-white disabled:opacity-50';
const next = 'shrink-0 rounded-xl bg-[var(--a600,#7c3aed)] px-6 py-2.5 text-sm font-bold text-white disabled:opacity-50';
const muted = 'text-xs text-slate-600 dark:text-[#a9c4de]';
const DRAFT = 'fc_onboard_draft';
const errText = (e: any, fallback: string) => e?.response?.data?.message || fallback;

// `initial`: review saved rates. The same two steps (zone rates, charges) open already filled, with no upload or questions.
export default function OnboardPage({ embedded = false, title, onManual, onDone, onStage, jumpTo, initial }: { embedded?: boolean; title?: React.ReactNode; onManual?: () => void; onDone?: () => void; onStage?: (s: 'charges' | 'rates' | null) => void; jumpTo?: { stage: 'charges' | 'rates'; n: number } | null; initial?: Result } = {}) {
  const navigate = useNavigate();
  const card = embedded ? '' : CARD; // inside the sign-up card the outer box is the only box
  const [files, setFiles] = useState<File[]>([]);
  const [session, setSession] = useState('');
  const [answers, setAnswers] = useState<Answers>({});
  const [history, setHistory] = useState<string[]>([]); // ids answered, for Back
  const [question, setQuestion] = useState<Question | null>(null);
  const [result, setResult] = useState<Result | null>(initial ?? null);
  const [typed, setTyped] = useState('');
  const [picked, setPicked] = useState<number | string | null>(null); // the answer being checked, shown as selected
  const [busy, setBusy] = useState('');
  const [saved, setSaved] = useState(false);
  const [sel, setSel] = useState(0); // partner shown on the review screen
  const [calc, setCalc] = useState<CalcInputs | null>(null); // calculator inputs, shared by every courier tab
  const [phase, setPhase] = useState<'charges' | 'rates'>('rates'); // review = the same two steps as the manual wizard: zone rates first, charges last
  // `${carrier}|${charge}` the user filled in, 0 included. Saved rates count as answered.
  const [answered, setAnswered] = useState<string[]>(() => (initial?.partners ?? []).flatMap((p) => Object.keys(p.priceRate).map((k) => `${p.name}|${k}`)));
  const [showChargeErrors, setShowChargeErrors] = useState(false);
  const zeroOkFor = (name: string) => new Set(answered.filter((a) => a.startsWith(`${name}|`)).map((a) => a.slice(name.length + 1)));
  const [showReverse, setShowReverse] = useState(false); // after a Save attempt with reverse pickup unanswered
  const [seen, setSeen] = useState<string[]>([]); // carriers whose zone rates were on screen: ticked on their tab
  const curName = result?.partners[Math.min(sel, result.partners.length - 1)]?.name;
  useEffect(() => { if (phase === 'rates' && curName && !busy) setSeen((s) => (s.includes(curName) ? s : [...s, curName])); }, [phase, curName, busy]);
  // The host's steps panel can open either review step (a new `n` = a new click).
  useEffect(() => { if (jumpTo) { setPhase(jumpTo.stage); window.scrollTo({ top: 0 }); } }, [jumpTo?.n]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { onStage?.(!saved && result && !busy ? phase : null); }, [phase, result, saved, busy]); // eslint-disable-line react-hooks/exhaustive-deps
  // Leaving this screen must clear the host's stage, or its steps panel keeps showing a review that is no longer on screen.
  useEffect(() => () => onStage?.(null), []); // eslint-disable-line react-hooks/exhaustive-deps
  // Edits made on the review screen (charges, zone rates) go straight into the partner that will be saved.
  const edit = (name: string, patch: Partial<Partner>) => setResult((r) => (r ? { ...r, partners: r.partners.map((p) => (p.name === name ? { ...p, ...patch } : p)) } : r));

  // One rate key at a time, from the latest state, so two keys written in a row (divisor + kFactor, ODA) both stick.
  const editRate = (name: string, k: string, v: unknown) => setResult((r) => (r ? { ...r, partners: r.partners.map((p) => (p.name === name ? { ...p, priceRate: { ...p.priceRate, [k]: v } } : p)) } : r));
  // Partners priced from the same quotation share its charges: a change on one tab goes to all of them (zone rates, pickup rules and reverse pickup stay per courier).
  const sameQuote = (name: string) => {
    const c = result?.partners.find((p) => p.name === name)?.contract;
    return result?.partners.filter((p) => c && p.contract === c).map((p) => p.name) ?? [name];
  };
  const editCharge = (name: string, k: string, v: unknown) => { const group = sameQuote(name); setResult((r) => (r ? { ...r, partners: r.partners.map((p) => (group.includes(p.name) ? { ...p, priceRate: { ...p.priceRate, [k]: v } } : p)) } : r)); };

  const step = async (next: Answers, upload?: File[], sid = session) => {
    setBusy(upload ? 'Reading your files' : 'Checking your answer');
    const t0 = performance.now();
    const label = upload ? 'files' : (question?.title || 'step').slice(0, 60);
    try {
      let body: FormData | object = { session: sid, answers: next };
      if (upload) {
        const form = new FormData();
        upload.forEach((f) => form.append('files', f));
        body = form;
      }
      const { data } = await axios.post(`${API_BASE_URL}/api/utsf-generator/onboard`, body);
      const kept = { ...next };
      (data.drop || []).forEach((id: string) => delete kept[id]);
      // Timing per step (browser total vs extractor), kept in window.__onboardTiming and the console to judge whether each wait is worth it.
      const row = { step: label, total_s: +((performance.now() - t0) / 1000).toFixed(1), extractor_s: +((data.ms || 0) / 1000).toFixed(1) };
      ((window as any).__onboardTiming ||= []).push(row);
      console.info('[onboard timing]', row);
      setSession(data.session); setAnswers(kept); setQuestion(data.question || null); setResult(data.result || null); setTyped('');
      // The generator only returns a result once docket and fuel were read from the quotation or asked, so their 0 is an answer.
      setAnswered((a) => [...a, ...(data.result?.partners ?? []).flatMap((p: Partner) => [`${p.name}|docketCharges`, `${p.name}|fuel`]).filter((x: string) => !a.includes(x))]);
    } catch (e: any) {
      if (sid && !upload && resuming.current) { sessionStorage.removeItem(DRAFT); setSession(''); setAnswers({}); setHistory([]); }
      else toast.error(errText(e, 'Could not read these files.'));
    } finally { resuming.current = false; setBusy(''); }
  };

  // A refresh, a re-mount or a dev hot-reload must not throw away answers: keep the session + answers and pick up where they stopped.
  const resuming = useRef(false);
  useEffect(() => {
    if (initial) return;
    try {
      const d = JSON.parse(sessionStorage.getItem(DRAFT) || 'null');
      if (d?.session) { resuming.current = true; setSession(d.session); setAnswers(d.answers || {}); setHistory(d.history || []); step(d.answers || {}, undefined, d.session); }
    } catch { /* no usable draft */ }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (session && !saved && (question || result)) sessionStorage.setItem(DRAFT, JSON.stringify({ session, answers, history }));
    if (saved) sessionStorage.removeItem(DRAFT);
  }, [session, answers, history, question, result, saved]);

  const answer = (value: number | string) => {
    if (!question) return;
    if (!session) { toast('Preview only: add your files to answer for real.'); return; }
    setPicked(value);
    setHistory((h) => [...h.filter((id) => id !== question.id), question.id]);
    step({ ...answers, [question.id]: value });
  };

  const back = () => {
    const last = history[history.length - 1];
    const next = { ...answers };
    delete next[last]; delete next[`${last}:ok`];
    setHistory((h) => h.slice(0, -1));
    step(next);
  };

  const save = async () => {
    if (!result) return;
    if (!session && !initial) { toast('Preview only: nothing is saved.'); return; }
    const open = result.partners.findIndex((p) => (p.priceRate as Record<string, unknown>).reversePickup === undefined);
    if (open >= 0) { setSel(open); setPhase('rates'); setShowReverse(true); toast.error(`Choose Yes or No for reverse pickup (${result.partners[open].name}).`); return; }
    const need = result.partners.findIndex((p) => missingRequiredCharges(p.priceRate as any, zeroOkFor(p.name)).length > 0);
    if (need >= 0) { setSel(need); setShowChargeErrors(true); toast.error(`Fill in the required charges for ${result.partners[need].name}. Type 0 if there is none.`); return; }
    const base = `${API_BASE_URL}/api/transporter`;
    try {
      for (const p of result.partners) {
        setBusy(`Saving ${p.name}…`);
        // A review changes rates only: the saved pincode list is left as it is (not sent back).
        const rates = { priceRate: p.priceRate, zoneRates: p.zoneRates, service: initial ? undefined : p.service, confirmed: true };
        if (!p.courier) { await axios.put(`${base}/price/me`, rates); continue; }
        let id: string;
        if (p.lineId) id = p.lineId;
        else try {
          id = (await axios.post(`${base}/lines`, { courier: p.courier })).data.line._id;
        } catch (e: any) {
          if (e?.response?.status !== 409) throw e;
          const lines = (await axios.get(`${base}/lines`)).data.lines || [];
          const found = lines.find((l: { courier: string }) => l.courier.toLowerCase() === p.courier.toLowerCase());
          if (!found) throw e;
          id = found._id;
        }
        await axios.put(`${base}/lines/${id}/rates`, rates);
      }
      setSaved(true);
      // Inside the setup wizard there is no "saved" page: go straight to the next step (KYC) while the loader is still up.
      if (onDone) { setBusy('Opening the next step'); await onDone(); }
    } catch (e: any) {
      toast.error(errText(e, 'Could not save. Please try again.'));
    } finally { setBusy(''); }
  };

  const addFiles = (list: FileList | null) => {
    const next = [...files];
    for (const f of list ? [...list] : []) {
      if (f.name.startsWith('~$')) continue; // Excel's hidden lock file: unreadable while open, and it failed the whole upload
      if (!/\.(pdf|csv|xlsx|xlsm)$/i.test(f.name)) { toast.error(`${f.name}: only PDF, Excel or CSV files.`); continue; }
      if (f.size > MAX_FILE_SIZE) { toast.error(`${f.name} is bigger than ${MAX_FILE_SIZE / 1024 / 1024} MB.`); continue; }
      if (next.some((x) => x.name === f.name && x.size === f.size)) continue;
      if (next.length >= MAX_UPLOAD_FILES) { toast.error(`You can add up to ${MAX_UPLOAD_FILES} files.`); break; }
      next.push(f);
    }
    setFiles(next);
  };

  // Zone rates come first; reverse pickup must be answered before the charges step.
  const goCharges = () => {
    const open = result?.partners.findIndex((p) => (p.priceRate as Record<string, unknown>).reversePickup === undefined) ?? -1;
    if (open >= 0 && result) { setSel(open); setShowReverse(true); toast.error(`Choose Yes or No for reverse pickup (${result.partners[open].name}).`); return; }
    setPhase('charges'); window.scrollTo({ top: 0 });
  };

  const restart = () => { sessionStorage.removeItem(DRAFT); setPhase('rates'); setSel(0); setSeen([]); setAnswered([]); setFiles([]); setSession(''); setAnswers({}); setHistory([]); setQuestion(null); setResult(null); setSaved(false); };

  const banner = (
    <div>
      <p className="text-sm font-extrabold leading-snug text-slate-900 dark:text-white">⏱️ Please answer these questions: 10 minutes right now save you 3-4 hours everyday </p>
      <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-300">📞 No more rate calls · 🧾 One-time setup · 🤔 Not sure? Write "not sure"</p>
    </div>
  );

  return (
    <div className={embedded ? "space-y-4" : "max-w-[1400px] mx-auto p-4 sm:p-6 space-y-4"}>
      {busy && !question && <TruckProgressAnimation violet popup message={`${busy.replace(/…$/, '')}…`} expectedMs={/files/.test(busy) ? 60000 : 20000} />}

      {!busy && saved && (
        <div className={`${card} text-center space-y-3`}>
          <Check className="mx-auto text-[var(--a600,#7c3aed)]" size={32} />
          <p className="text-lg font-extrabold">Your rates are saved.</p>
          <button type="button" className={primary} onClick={() => (onDone ? onDone() : navigate('/overview'))}>{onDone ? 'Continue' : 'Go to dashboard'}</button>
        </div>
      )}

      {/* Stays on screen behind the reading pop-up, so the first upload never leaves a blank page. */}
      {!saved && !question && !result && (
        <div className={`${card} space-y-4 ${busy ? 'pointer-events-none select-none' : ''}`} aria-busy={!!busy}>
          <div>
            {title ?? (!embedded && <h1 className="text-xl font-extrabold">Add your rates</h1>)}
            {!embedded && <p className={muted}>Add your rate quotation (PDF) and your pincode list (Excel or CSV). Selling other couriers too? Add one list for each.</p>}
          </div>
          <label className="flex cursor-pointer flex-col items-center gap-2 rounded-2xl border-2 border-dashed border-slate-300 p-6 text-sm font-bold">
            <FileUp size={24} /> Choose files
            <span className="text-xs font-medium text-slate-500">PDF, Excel or CSV · up to {MAX_UPLOAD_FILES} files · {MAX_FILE_SIZE / 1024 / 1024} MB each</span>
            <input type="file" multiple accept=".pdf,.csv,.xlsx,.xlsm" className="sr-only" onChange={(e) => { addFiles(e.target.files); e.target.value = ''; }} />
          </label>
          {files.length > 0 && (
            <ul className="space-y-1.5">
              {files.map((f) => (
                <li key={f.name + f.size} className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium">
                  <span className="truncate">{f.name}</span>
                  <button type="button" aria-label={`Remove ${f.name}`} onClick={() => setFiles(files.filter((x) => x !== f))} className="shrink-0 text-slate-400 hover:text-red-500"><X size={14} /></button>
                </li>
              ))}
            </ul>
          )}
          <button type="button" className={primary} disabled={!files.length} onClick={() => step({}, files)}>Continue</button>
          <button type="button" className={`${muted} w-full underline`} onClick={() => (onManual ? onManual() : navigate('/addprice'))}>I don't have documents — enter details manually</button>
          {import.meta.env.DEV && (
            <div className="flex items-center gap-2 border-t border-dashed pt-2">
              <span className={muted}>DEV preview:</span>
              <button type="button" className="rounded border px-2 py-1 text-xs font-bold" onClick={() => { import('./onboardResultPreview').then((m) => { setResult(m.PREVIEW_RESULT); setPhase('rates'); }); }}>Review screen (zone rates)</button>
            </div>
          )}
        </div>
      )}

      {!saved && question && (
        <div className={`${card} space-y-4`}>
          {banner}
          <div className={busy ? 'pointer-events-none select-none space-y-4' : 'space-y-4'} aria-busy={!!busy}>
          <div className="flex items-center justify-between">
            <span className={muted}>Question {history.length + 1}</span>
            {history.length > 0 && <button type="button" onClick={back} className={`${muted} inline-flex items-center gap-1`}><ArrowLeft size={14} /> Back</button>}
          </div>
          <h2 className="text-lg font-extrabold leading-snug">{question.title}</h2>
          {question.help && <p className="rounded-xl bg-slate-50 dark:bg-white/5 p-3 text-sm">{question.help}</p>}
          {question.table && <Table head={question.table.head} rows={question.table.rows} />}
          {question.error && <p className="text-sm font-bold text-rose-600">{question.error}</p>}
          <div className="space-y-2">
            {question.options.map((label, i) => {
              const chosen = !!busy && picked === i;
              return (
                <button key={label} type="button" onClick={() => answer(i)}
                  className={`flex w-full items-center justify-between rounded-xl border px-4 py-3 text-left text-sm font-bold transition-opacity ${chosen ? 'border-[var(--a600,#7c3aed)] bg-violet-50 text-[var(--a600,#7c3aed)] ring-2 ring-violet-200' : 'border-slate-300 dark:border-[#1d3f5c] hover:border-[var(--a600,#7c3aed)]'} ${busy && !chosen ? 'opacity-40' : ''}`}>
                  {label}
                  {chosen && <Check size={18} />}
                </button>
              );
            })}
          </div>
          {!!busy && typeof picked === 'string' && (
            <p className="flex items-center justify-between rounded-xl border border-[var(--a600,#7c3aed)] bg-violet-50 px-4 py-3 text-sm font-bold text-[var(--a600,#7c3aed)] ring-2 ring-violet-200"><span className="min-w-0 break-words">You wrote: {picked}</span><Check size={18} className="shrink-0" /></p>
          )}
          {question.typed && (
            <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); if (typed.trim()) answer(typed.trim()); }}>
              <input value={typed} onChange={(e) => setTyped(e.target.value)} aria-label="Your answer"
                placeholder={question.options.length ? 'Or write in English or Hinglish, clearly' : 'Write in English or Hinglish, clearly'}
                className="min-w-0 flex-1 rounded-xl border border-slate-300 dark:border-[#1d3f5c] bg-transparent px-3 py-2 text-sm outline-none focus:border-slate-900 dark:focus:border-white" />
              <button type="submit" className="rounded-xl bg-slate-900 px-5 text-sm font-bold text-white">Next</button>
            </form>
          )}
          </div>
          {busy && <TruckProgressAnimation violet popup message={`${busy.replace(/…$/, '')}…`} expectedMs={20000} />}
        </div>
      )}

      {/* Stays on screen behind the saving pop-up, so the user sees the step they were on, not a blank page. */}
      {result && (!saved || busy) && (
        <>
          <div className="flex items-start justify-between gap-3">
            <div>
            <h1 className="text-xl font-extrabold">{phase === 'charges' ? 'Check your charges' : 'Check your zone rates'}</h1>
            <p className={muted}>{phase === 'charges' ? 'Read from your quotation. Check the price on the right, then save.' : 'The price shippers will see, and the rate for every pair of zones.'}</p>
            </div>
            {phase === 'charges'
              ? <button type="button" className={next} onClick={save}>Save &amp; next</button>
              : <button type="button" className={next} onClick={goCharges}>Next</button>}
          </div>
          {result.partners.length > 1 && (
            <div className="flex flex-wrap items-center gap-1.5">
              {result.partners.map((p, i) => {
                const on = i === Math.min(sel, result.partners.length - 1);
                const done = phase === 'rates' && seen.includes(p.name);
                return (
                  <button key={p.name} type="button" onClick={() => setSel(i)}
                    className={`inline-flex items-center gap-1 rounded-full border px-3 py-1 text-xs font-bold ${on ? 'border-[var(--a600,#7c3aed)] bg-violet-50 text-[var(--a600,#7c3aed)]' : 'border-slate-300 text-slate-700 dark:text-slate-200'}`}>
                    {done && <Check size={12} className="text-emerald-600" aria-label="checked" />}{p.name}
                  </button>
                );
              })}
              {phase === 'rates' && <span className={`${muted} ml-1`}>{seen.length} of {result.partners.length} checked</span>}
            </div>
          )}
          {(() => {
            const p = result.partners[Math.min(sel, result.partners.length - 1)];
            // Not-priced items change what shippers pay, so they sit right under the price, not at the bottom.
            const warn = result.notPriced.length > 0 && (
              <div className="flex gap-2 rounded-2xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
                <AlertTriangle size={18} className="mt-0.5 shrink-0" />
                <div className="space-y-1">
                  <p className="font-bold">Not added to your prices</p>
                  <p>Your quotation has {result.notPriced.length > 1 ? 'these rules' : 'this rule'}, but we can't calculate {result.notPriced.length > 1 ? 'them' : 'it'} yet. Shippers will see prices without {result.notPriced.length > 1 ? 'them' : 'it'}, so bill the difference to the shipper yourself:</p>
                  <ul className="list-inside list-disc font-semibold">{result.notPriced.map((x) => <li key={x}>{x}</li>)}</ul>
                </div>
              </div>
            );
            return phase === 'charges' ? (
              <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_21rem] lg:items-start">
                <div className={`${CARD} !p-3`}>
                  {sameQuote(p.name).length > 1 && <p className="mb-2 rounded-lg bg-violet-50 px-3 py-2 text-xs font-semibold text-violet-800 dark:bg-white/5 dark:text-violet-200">One quotation covers {sameQuote(p.name).join(', ')}. A charge you change here is changed for all {sameQuote(p.name).length}.</p>}
                  <ChargesEditor single rate={p.priceRate as any} showErrors={showChargeErrors} zeroOk={zeroOkFor(p.name)} onAnswered={(k) => setAnswered((a) => [...a, ...sameQuote(p.name).map((n) => `${n}|${k}`).filter((x) => !a.includes(x))])} onChange={(k, v) => editCharge(p.name, k, v)} />
                </div>
                <div className="lg:sticky lg:top-24"><RateCalculator key={p.name} priceRate={p.priceRate} zoneRates={p.zoneRates as any} service={p.service as any} lane={p.lane as any} zeroOk={zeroOkFor(p.name)} saved={calc} onSave={setCalc} /></div>
              </div>
            ) : (
              <div className="space-y-4">
                <PickupSettings p={p} showReverse={showReverse} onChange={(k, v) => editRate(p.name, k, v)} />
                <ZoneRates key={p.name} p={p} onChange={(zr) => edit(p.name, { zoneRates: zr })} />
                {warn}
              </div>
            );
          })()}
          <div className="sticky bottom-0 -mx-1 space-y-1 bg-white/95 px-1 pb-1 pt-2 backdrop-blur dark:bg-[#0b1b2b]/95">
            {phase === 'charges' && <button type="button" className={`${muted} w-full underline`} onClick={() => { setPhase('rates'); window.scrollTo({ top: 0 }); }}>Back to zone rates</button>}
            {initial
              ? <button type="button" className={`${muted} w-full underline`} onClick={() => (onDone ? onDone() : navigate(-1))}>Close without saving</button>
              : <button type="button" className={`${muted} w-full underline`} onClick={restart}>Something is wrong, start again</button>}
          </div>
        </>
      )}

    </div>
  );
}

function Table({ head, rows }: { head: string[]; rows: (string | number)[][] }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-xs">
        <thead><tr>{head.map((h, i) => <th key={h} className={`border-b py-1 pr-3 text-left font-bold ${i === 0 ? 'w-2/5' : ''}`}>{h}</th>)}</tr></thead>
        <tbody>{rows.map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j} className="border-b border-slate-100 dark:border-white/10 py-1 pr-3">{c}</td>)}</tr>)}</tbody>
      </table>
    </div>
  );
}

// Pickup rules shown above the zone matrix, two lines: office opens + closes; reverse pickup + weekly off.
function PickupSettings({ p, onChange, showReverse }: { p: Partner; onChange: (k: string, v: unknown) => void; showReverse: boolean }) {
  const r = p.priceRate as Record<string, any>;
  const off: number[] = r.closedDays || [];
  const lab = 'text-sm font-semibold text-slate-700 dark:text-white';
  return (
    <div className={`${CARD} space-y-2 !p-3`}>
      <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
        <div className={`${lab} flex items-center gap-2`}>Office opens
          <TimeField label="Office opens" defaultPeriod="AM" value={r.pickupOpen} onChange={(v) => onChange('pickupOpen', v)} /></div>
        <div className={`${lab} flex items-center gap-2`}>Office closes / last same-day pickup
          <TimeField label="Office closes" defaultPeriod="PM" value={r.pickupCutoff} onChange={(v) => onChange('pickupCutoff', v)} /></div>
      </div>
      <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
        <ReversePickupToggle inline value={r.reversePickup} error={showReverse} onChange={(v) => onChange('reversePickup', v)} />
        <div className="flex flex-wrap items-center gap-1.5">
          <span className={`${lab} mr-1`}>No pickups on</span>
          {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((name, d) => {
            const on = off.includes(d);
            return (
              <button key={name} type="button" aria-pressed={on} onClick={() => onChange('closedDays', on ? off.filter((x) => x !== d) : [...off, d].sort())}
                className={`rounded-lg border px-2.5 py-1 text-xs font-semibold ${on ? 'border-red-300 bg-red-50 text-red-700' : 'border-slate-300 bg-white text-slate-600 dark:border-[#1d3f5c] dark:bg-[#0d2438] dark:text-[#8fb0cf]'}`}>{name}</button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

// Zone rates, rupees per kg: row = pickup zone, column = delivery zone. Same numbers the shipper's price comes from.
function ZoneRates({ p, onChange }: { p: Partner; onChange: (zr: Record<string, unknown>) => void }) {
  const zr = p.zoneRates as Record<string, Record<string, number>>;
  const rows = Object.keys(zr);
  const cols = Array.from(new Set(rows.flatMap((r) => Object.keys(zr[r] || {}))));
  const set =(r: string, c: string, raw: string) => {
    const n = parseFloat(raw);
    const row = { ...zr[r] };
    if (raw === '' || Number.isNaN(n) || n <= 0) delete row[c]; else row[c] = n;
    onChange({ ...zr, [r]: row });
  };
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

  const zname = (z: string) => p.derived?.find((d) => d.zone === z)?.label ?? z; // e.g. X3 -> Leh–Ladakh
  const corner = <th className="w-16 whitespace-nowrap pr-1 text-left text-[10px] font-semibold text-slate-600 dark:text-[#a9c4de]">From ↓ To →</th>;
  if (!rows.length) return null;

  return (
    <div className={`${CARD} !p-4 space-y-3`}>
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="text-sm font-extrabold">Zone rates</h3>
          <p className={muted}>₹ per kg, from the pickup zone (row) to the delivery zone (column)</p>
        </div>
        <button type="button" onClick={() => setOpen(true)} className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-[var(--a600,#7c3aed)] px-3 py-1.5 text-xs font-bold text-[var(--a600,#7c3aed)] hover:bg-violet-50">
          <Maximize2 size={14} /> Expand
        </button>
      </div>
      {/* Read-only overview that shrinks to the card: no inner scroll. Editing happens in the expanded view. */}
      <table className="w-full table-fixed border-separate border-spacing-0.5 text-[10px]">
        <thead><tr>{corner}{cols.map((c) => <th key={c} className="font-bold">{zname(c)}</th>)}</tr></thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r}>
              <th className="pr-1 text-left font-bold">{r}</th>
              {cols.map((c) => (
                <td key={c} className={`h-7 rounded bg-slate-50 text-center text-xs tabular-nums dark:bg-white/5`}>{zr[r]?.[c] ?? ''}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {p.derived?.map((d) => <p key={d.zone} className={muted}>{d.label} column = {d.how}, from your quotation. Change any number if it is wrong.</p>)}

      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3 backdrop-blur-sm" style={pin}
          onMouseDown={(e) => { if (e.target === e.currentTarget) setOpen(false); }}>
          {/* w-fit: the pop-up is exactly as big as the grid; it only scrolls if the screen is smaller than the grid. */}
          <div role="dialog" aria-modal="true" aria-label={`${p.name} zone rates`} className="relative max-h-full w-fit max-w-full overflow-auto rounded-2xl bg-white p-5 shadow-2xl dark:bg-[#0b1b2b]">
            <button type="button" onClick={() => setOpen(false)} aria-label="Close" className="absolute right-3 top-3 rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-white/10"><X size={18} /></button>
            <h3 className="pr-8 text-base font-extrabold">{p.name} zone rates</h3>
            <p className={`${muted} mb-3`}>₹ per kg · click any number to change it · it is saved with “Looks right, save”.</p>
            <table className="border-separate border-spacing-1 text-sm">
              <thead><tr>{corner}{cols.map((c) => <th key={c} className="font-bold">{zname(c)}</th>)}</tr></thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r}>
                    <th className="pr-2 text-left font-bold">{r}</th>
                    {cols.map((c) => (
                      <td key={c} className={`rounded bg-slate-50 p-0 dark:bg-white/5`}>
                        <input type="number" min={0} step="0.1" defaultValue={zr[r]?.[c] ?? ''} onBlur={(e) => set(r, c, e.target.value)} aria-label={`${r} to ${c}`}
                          className="h-9 w-14 rounded bg-transparent text-center tabular-nums outline-none [appearance:textfield] hover:bg-white/70 focus:bg-white focus:ring-2 focus:ring-[var(--a600,#7c3aed)] dark:hover:bg-white/10 dark:focus:bg-[#0b1b2b] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none" />
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
            <button type="button" onClick={() => setOpen(false)} className={`${primary} mt-4`}>Done</button>
          </div>
        </div>
      )}
    </div>
  );
}
