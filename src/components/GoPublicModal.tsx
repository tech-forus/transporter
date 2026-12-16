import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import axios from 'axios';
import toast from 'react-hot-toast';
import { ArrowRight, Building2, Camera, Check, FileText, Globe, CreditCard, Home, Landmark, Lock, ShieldCheck, Sparkles, Truck, Warehouse, X } from 'lucide-react';
import { usePublicStatus, requestGoPublic, WAITING_SHIPPERS_LABEL, type PublicStatus } from './GoPublicCard';
import { useRateSetup } from '../hooks/useRateSetup';
import { IS_WEB } from '../config/host';
import { useModalIframePin } from '../hooks/useModalIframePin';
import { API_BASE_URL } from '../config/apiConfig';

/** What the "waiting" card shows. The dashboard passes its map numbers; other pages fall back to the platform figure. */
export interface Reach { shippers: number; weekly: number; km: number; place: string }

/** Nothing usable uploaded yet (or a paper was turned down): the transporter has something to do before going public. */
export const kycMissing = (kyc: PublicStatus['kycStatus']) => kyc === 'not_started' || kyc === 'rejected';

// Your deal price with shipper A never reaches shipper B. Backed by the server: a shipper's custom rates are withdrawn
// from the market (transporterRatesController rateMode 'custom', vendorRowSyncService referralPublic:false); other
// shippers only ever see the transporter's own public rates.
const PrivacyDiagram: React.FC = () => (
  <svg viewBox="0 0 360 150" className="w-full" role="img" aria-label="Shipper A and shipper B each see only their own contract rate. They never see each other's.">
    <path d="M120 50 H150 M210 50 H240" stroke="var(--a600,#7c3aed)" strokeWidth="2.5" strokeLinecap="round" />
    <path d="M70 84 Q70 132 180 132 Q290 132 290 84" fill="none" stroke="#ef4444" strokeWidth="2" strokeDasharray="5 5" />
    {[{ x: 10, name: 'Shipper A', price: '₹18 / kg' }, { x: 240, name: 'Shipper B', price: '₹21 / kg' }].map(s => (
      <g key={s.name}>
        <rect x={s.x} y="16" width="110" height="68" rx="12" className="fill-white stroke-slate-200 dark:fill-[#0d2438] dark:stroke-white/15" strokeWidth="1.5" />
        <text x={s.x + 55} y="40" textAnchor="middle" className="fill-slate-900 text-[13px] font-bold dark:fill-white">{s.name}</text>
        <text x={s.x + 55} y="58" textAnchor="middle" className="fill-slate-500 text-[10px] dark:fill-slate-400">sees only own rate</text>
        <rect x={s.x + 22} y="64" width="66" height="14" rx="7" fill="var(--a100,#ede9fe)" />
        <text x={s.x + 55} y="75" textAnchor="middle" className="text-[10px] font-bold" fill="var(--a700,#6d28d9)">🔒 {s.price}</text>
      </g>
    ))}
    <circle cx="180" cy="50" r="30" fill="var(--a600,#7c3aed)" />
    <text x="180" y="55" textAnchor="middle" className="fill-white text-[14px] font-black">You</text>
    <circle cx="180" cy="132" r="11" fill="#ef4444" />
    <path d="M175 127 L185 137 M185 127 L175 137" stroke="#fff" strokeWidth="2.2" strokeLinecap="round" />
    <text x="180" y="112" textAnchor="middle" className="fill-red-600 text-[10px] font-bold dark:fill-red-400">never shared</text>
  </svg>
);

// Both cards of a popup share this shell (same border, head, sentence, visual, foot line), so they mirror each other.
const InfoCard: React.FC<{ icon: React.ReactNode; title: string; line: React.ReactNode; foot: React.ReactNode; children: React.ReactNode }> = ({ icon, title, line, foot, children }) => (
  <div className="flex flex-col rounded-2xl border-2 border-[var(--a600,#7c3aed)] bg-[var(--a50,#f5f3ff)] p-4 dark:bg-white/5">
    <h2 className="flex items-center gap-2 text-lg font-black leading-tight text-slate-900 dark:text-white">
      <span className="grid h-8 w-8 flex-none place-items-center rounded-full bg-[var(--a600,#7c3aed)] text-white">{icon}</span>
      {title}
    </h2>
    <p className="mt-2 text-sm font-semibold text-slate-700 md:min-h-[2.5rem] dark:text-slate-200">{line}</p>
    {children}
    <p className="mt-2 flex items-center justify-center gap-1.5 text-center text-xs text-slate-600 dark:text-slate-300">{foot}</p>
  </div>
);

// The one privacy message, shared by both screens so it reads the same everywhere.
const PrivacyPanel: React.FC = () => (
  <InfoCard
    icon={<Lock size={16} />}
    title="Your contract rates stay private"
    line={<>A separate rate you set for Shipper A is <b className="text-[var(--a700,#6d28d9)] dark:text-[var(--a-dark-text,#c4b5fd)]">never shown</b> to Shipper B.</>}
    foot={<><Globe size={13} className="flex-none text-[var(--a600,#7c3aed)]" />New shippers see your main rates. Prices are examples.</>}
  >
    <div className="mt-2 hidden md:block"><PrivacyDiagram /></div>
  </InfoCard>
);

const GoPublicModal: React.FC<{ open: boolean; onClose: () => void; reach?: Reach; onDone?: () => void }> = ({ open, onClose, reach, onDone }) => {
  const { status, refresh } = usePublicStatus();
  const { needsSetup, setupPath, isAggregator } = useRateSetup();
  const pinStyle = useModalIframePin(open);
  const [busy, setBusy] = useState(false);
  // Linked shippers who are priced from the main rates, which going public shows to everyone. Set = ask before sending.
  const [onMain, setOnMain] = useState<{ linkId: string; shipperName: string }[] | null>(null);
  useEffect(() => { if (!open) setOnMain(null); }, [open]);

  useEffect(() => {
    if (!open) return undefined;
    refresh();
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose, refresh]);

  if (!open) return null;

  const send = async () => {
    await requestGoPublic();
    toast.success('Sent! We will list you after a quick check.');
    await refresh();
    onClose();
    onDone?.();
  };
  const run = async (step: () => Promise<void>) => {
    setBusy(true);
    try { await step(); }
    catch (e: any) { toast.error(e?.response?.data?.message || 'Could not send. Please try again.'); }
    finally { setBusy(false); }
  };
  // A failed check stops here: never publish rates without knowing who is priced from them.
  const go = () => run(async () => {
    const links = (await axios.get(`${API_BASE_URL}/api/vendor-referral/my-links`)).data.data;
    const shared = links.filter((l: { rateMode: string }) => l.rateMode === 'shared');
    if (shared.length) setOnMain(shared);
    else await send();
  });

  const kyc = status?.kycStatus;
  const missing = kycMissing(kyc);
  const v = status && !status.eligible ? 'public' : status?.visibility;

  let body: React.ReactNode;
  if (!status) {
    body = <p className="p-8 text-center text-sm text-slate-500">Loading…</p>;
  } else if (!missing && (v === 'public' || v === 'pending_public')) {
    body = (
      <div className="p-6 text-center">
        <span className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-emerald-100 text-emerald-600"><Check size={24} /></span>
        <h2 className="mt-3 text-lg font-black text-slate-900 dark:text-white">{v === 'public' ? "You're already public" : 'Your request is with us'}</h2>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          {v === 'public' ? 'Every shipper can find and book you.' : 'We are checking it now. You will see the result here.'}
        </p>
        <button onClick={onClose} className="mt-5 rounded-lg bg-[var(--a600,#7c3aed)] px-5 py-2 text-sm font-bold text-white">OK</button>
      </div>
    );
  } else if (!missing && onMain) {
    const names = onMain.map(l => l.shipperName).join(', ');
    body = (
      <div className="p-6">
        <h2 className="flex items-center gap-2 pr-6 text-lg font-black text-slate-900 dark:text-white"><Lock size={20} className="flex-none text-amber-500" />Check this before you go public</h2>
        <p className="mt-3 text-sm text-slate-700 dark:text-slate-200"><b>{names}</b> {onMain.length > 1 ? 'use' : 'uses'} your <b>main rates</b>. Going public shows these rates to <b>every shipper</b>.</p>
        <p className="mt-3 rounded-xl bg-amber-50 p-3 text-sm text-amber-900 dark:bg-amber-900/20 dark:text-amber-100">
          Are these your contract rates? Save a separate rate for {onMain.length > 1 ? 'each of them' : 'them'}, then change your main rates.
        </p>
        <div className="mt-5 flex flex-wrap justify-end gap-2">
          <button onClick={() => run(send)} disabled={busy} className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-50 disabled:opacity-60 dark:border-white/15 dark:text-slate-300">{busy ? 'Sending…' : 'Rates are fine, go public'}</button>
          <Link to={isAggregator ? '/lines' : onMain.length === 1 ? `/profile/rates/edit?linkId=${onMain[0].linkId}` : '/profile'} onClick={onClose} className="rounded-lg bg-[var(--a600,#7c3aed)] px-4 py-2 text-sm font-bold text-white hover:opacity-90">Set a separate rate</Link>
        </div>
      </div>
    );
  } else if (missing) {
    const fix = kyc === 'rejected';
    body = (
      <div className="grid gap-3 p-4 md:grid-cols-2">
        <InfoCard
          icon={<ShieldCheck size={16} />}
          title={fix ? 'Fix your KYC first' : 'Finish your KYC first'}
          line={fix ? 'One of your papers needs a fix. Shippers only see checked transporters.' : 'Shippers only see checked transporters.'}
          foot={<><Check size={13} className="flex-none text-[var(--a600,#7c3aed)]" />{v === 'pending_public' ? 'Your request is saved. We check it after KYC.' : 'After KYC, you can go public.'}</>}
        >
          <ul aria-label="Keep these ready" className="mt-3 grid flex-1 grid-cols-4 gap-2 md:mt-2">
            {[
              { icon: <CreditCard size={18} />, name: isAggregator ? 'Aadhaar or PAN card' : 'Aadhaar card' },
              { icon: <Camera size={18} />, name: 'Live selfie' },
              { icon: <Warehouse size={18} />, name: 'Office or warehouse photos' },
              { icon: <Landmark size={18} />, name: 'Cancelled cheque' },
              { icon: <FileText size={18} />, name: 'GST certificate' },
              { icon: <Home size={18} />, name: 'Rent or ownership proof' },
              { icon: <Building2 size={18} />, name: 'COI (companies)' },
              { icon: <Truck size={18} />, name: 'Vehicle RC and DL (optional)' },
            ].map(d => (
              <li key={d.name} className="flex flex-col items-center justify-center gap-1 rounded-xl border border-slate-200 bg-white p-1.5 text-center dark:border-white/15 dark:bg-[#0d2438]">
                <span className="grid h-9 w-9 place-items-center rounded-full bg-[var(--a100,#ede9fe)] text-[var(--a700,#6d28d9)]">{d.icon}</span>
                <span className="text-[11px] font-bold leading-tight text-slate-800 dark:text-slate-100">{d.name}</span>
              </li>
            ))}
          </ul>
        </InfoCard>
        <PrivacyPanel />
        <div className="grid grid-cols-2 gap-4 md:col-span-2">
          <button onClick={onClose} className="rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm font-bold text-slate-700 hover:bg-slate-50 dark:border-white/15 dark:bg-transparent dark:text-slate-200">Not now</button>
          <Link to="/transporter-kyc" onClick={onClose} className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[var(--a600,#7c3aed)] px-4 py-3 text-sm font-bold text-white shadow-lg hover:opacity-90">
            {fix ? 'Fix KYC' : 'Start KYC'} <ArrowRight size={16} />
          </Link>
        </div>
      </div>
    );
  } else {
    body = (
      <div className="grid gap-4 p-5 md:grid-cols-2">
        {/* Space 1: who is waiting */}
        <div className="relative overflow-hidden flex flex-col justify-center rounded-2xl bg-gradient-to-br from-[var(--a500,#8b5cf6)] via-[var(--a600,#7c3aed)] to-[var(--a800,#5b21b6)] p-5 text-white">
          <div className="pointer-events-none absolute -right-10 -top-10 h-40 w-40 rounded-full bg-white/10" />
          <div className="pointer-events-none absolute -bottom-12 right-16 h-28 w-28 rounded-full bg-white/10" />
          <p className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-white/80"><Sparkles size={13} /> Customers are waiting for you</p>
          <p className="mt-2 text-5xl font-black leading-none tabular-nums">{reach ? reach.shippers.toLocaleString() : WAITING_SHIPPERS_LABEL}</p>
          <p className="mt-1 text-sm font-medium text-white/85">
            {reach ? `shippers within ${reach.km} km of ${reach.place}` : 'shippers on FreightCompare want transporters like you'}
          </p>
          {reach && <p className="mt-0.5 text-xs text-white/70">{reach.weekly.toLocaleString()} shipments booked every week · example numbers</p>}
          <div className="mt-4 grid grid-cols-3 gap-2 text-[11px] font-semibold">
            {['New shippers find you', 'They book you directly', 'You set your own prices'].map(t => (
              <span key={t} className="flex flex-col items-center gap-1 rounded-lg bg-white/15 px-2 py-2 text-center ring-1 ring-white/20"><Check size={14} className="flex-none" />{t}</span>
            ))}
          </div>
        </div>

        {/* Space 2: contract rates stay private */}
        <PrivacyPanel />

        {kyc === 'submitted' && <p className="text-xs text-slate-500 md:col-span-2 dark:text-slate-400">Your KYC is being checked. We list you as soon as it is approved.</p>}

        <div className="grid grid-cols-2 gap-4 md:col-span-2">
          {needsSetup ? (
            <Link to={setupPath} onClick={onClose} className="col-span-2 rounded-xl bg-[var(--a600,#7c3aed)] px-4 py-3 text-center text-sm font-bold text-white hover:opacity-90">Add your rates first</Link>
          ) : (
            <>
              <Link to={isAggregator ? '/lines' : '/profile/rates/edit'} onClick={onClose} className="rounded-xl border border-slate-200 bg-white px-4 py-3 text-center text-sm font-bold text-slate-700 hover:bg-slate-50 dark:border-white/15 dark:bg-transparent dark:text-slate-200">View my rates first</Link>
              <button onClick={go} disabled={busy} className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[var(--a600,#7c3aed)] px-4 py-3 text-sm font-bold text-white shadow-lg hover:opacity-90 disabled:opacity-60">
                {busy ? 'Sending…' : <>Go public <ArrowRight size={16} /></>}
              </button>
            </>
          )}
        </div>
      </div>
    );
  }

  // Two columns only where there are two things to show; short messages stay small.
  const wide = !!status && (missing || (!onMain && v !== 'public' && v !== 'pending_public'));

  return (
    <div
      className={`fixed inset-0 z-[100] flex justify-center overflow-y-auto bg-slate-900/60 p-4 backdrop-blur-sm ${IS_WEB ? 'items-start' : 'items-center'}`}
      style={pinStyle}
      onClick={onClose}
    >
      <div role="dialog" aria-modal="true" onClick={e => e.stopPropagation()} className={`relative h-fit w-full rounded-3xl bg-white shadow-2xl dark:bg-[#0a1c2e] ${wide ? 'max-w-4xl' : 'max-w-md'}`}>
        <button onClick={onClose} aria-label="Close" className="absolute -right-2 -top-2 z-10 grid h-7 w-7 place-items-center rounded-full bg-white text-slate-500 shadow hover:text-slate-800 dark:bg-white/10 dark:text-slate-300">
          <X size={15} />
        </button>
        {body}
      </div>
    </div>
  );
};

export default GoPublicModal;
