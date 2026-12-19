import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, MapPin, Users, PackageCheck, PieChart } from 'lucide-react';
import { buildSampleDemand, summarise } from '../lib/demandSample';

import DemandMap from '../components/demand/DemandMap';
import { useKyc } from '../components/KycGate';
import { useLocation, useNavigate } from 'react-router-dom';
import { usePublicStatus } from '../components/GoPublicCard';
import GoLiveChoices from '../components/GoLiveChoices';
import { useRateSetup } from '../hooks/useRateSetup';
import axios from 'axios';
import { API_BASE_URL } from '../config/apiConfig';
import { getPincodeCentroid } from '../lib/pincodeCentroid';
import { HOST, IS_VIEWPORT_FRAME } from '../config/host';
import { useHostViewport } from '../lib/hostViewport';

const MIN_KM = 0.5, MAX_KM = 100, STEP_KM = 0.1; // 100 m steps
/** 12 -> "12", 12.3 -> "12.3" (never 12.299999). */
const fmtKm = (km: number) => String(Math.round(km * 10) / 10);

/** Height of the map hero on large screens, so it fills the space between the header and the footer.
 *  Standalone: the window under the 5rem header. On the website the iframe cannot see the host window, but it boots at the
 *  host's visible height (the host sizes it to the window), so remember that once per session; 16px less clears the website header.
 *  A fixed pixel value, never vh, so it cannot feed the iframe-resize loop that useReportIframeHeight guards against.
 *  The app (null) keeps the bounded fallback. */
function fullScreenHeight(): string | null {
  if (HOST === 'standalone') return 'calc(100vh - 5rem)';
  if (HOST !== 'web' || IS_VIEWPORT_FRAME) return null;
  try {
    let h = Number(sessionStorage.getItem('fc_web_base_vh'));
    if (!(h > 0)) { h = window.innerHeight; sessionStorage.setItem('fc_web_base_vh', String(h)); }
    return `${Math.max(440, h - 16)}px`;
  } catch { return null; }
}

/** Eases a displayed number toward its target so changes read as motion, not a jump. */
function useCountUp(target: number) {
  const [v, setV] = useState(0);
  const cur = useRef(0);
  useEffect(() => {
    let raf = 0, last = performance.now();
    const step = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000); last = now;
      cur.current += (target - cur.current) * Math.min(1, dt * 8);
      if (Math.abs(target - cur.current) < 0.5) cur.current = target;
      setV(Math.round(cur.current));
      if (cur.current !== target) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [target]);
  return v;
}

const accentHex = () => {
  const v = getComputedStyle(document.documentElement).getPropertyValue('--a600').trim();
  return /^#[0-9a-f]{6}$/i.test(v) ? v : '#7c3aed';
};

const GLASS = 'border border-white/70 bg-white/85 shadow-xl shadow-slate-900/10 backdrop-blur-xl dark:border-white/10 dark:bg-[#0d2438]/85';

const Stat: React.FC<{ icon: React.ReactNode; value: string; label: string; help: string }> = ({ icon, value, label, help }) => (
  <div className="rounded-xl bg-slate-50/90 p-3 dark:bg-white/5">
    <div className="flex items-start justify-between gap-1">
      <p className="text-2xl font-black leading-none tabular-nums text-slate-900 dark:text-white">{value}</p>
      <span className="grid h-6 w-6 place-items-center rounded-full bg-[color:var(--a100,#ede9fe)] text-[color:var(--a600,#7c3aed)] dark:bg-white/10">{icon}</span>
    </div>
    <p className="mt-2 text-[13px] font-semibold leading-tight text-slate-800 dark:text-slate-100">{label}</p>
    <p className="text-xs leading-tight text-slate-500 dark:text-slate-400">{help}</p>
  </div>
);

const AWAITING_LIVE = 'fc_awaiting_live';

const DashboardPage: React.FC = () => {
  const { status: pubStatus } = usePublicStatus();
  const kycLocked = !!pubStatus?.eligible && pubStatus.kycStatus !== 'verified' && pubStatus.kycStatus !== 'exempt';
  const underReview = !!pubStatus?.eligible && pubStatus.kycStatus === 'submitted';
  const choosing = !!pubStatus?.eligible && pubStatus.visibility !== 'public' && pubStatus.visibility !== 'pending_public';
  // Set by the upload flow after saving the public rates: celebrate once.
  const location = useLocation();
  const navigate = useNavigate();
  const celebrate = (location.state as { celebrate?: 'public' | 'pending_public' } | null)?.celebrate;
  const [popup, setPopup] = useState(false); // opens only from the Go public button
  const closePopup = useCallback(() => setPopup(false), []);
  const { needsSetup, setupPath } = useRateSetup();
  const { openKyc } = useKyc();
  // Chosen earlier and approved since (KYC verified): say "you're live" once.
  const [justLive, setJustLive] = useState(false);
  useEffect(() => {
    if (pubStatus?.visibility === 'pending_public') localStorage.setItem(AWAITING_LIVE, '1');
    else if (pubStatus?.visibility === 'public' && localStorage.getItem(AWAITING_LIVE)) { localStorage.removeItem(AWAITING_LIVE); setJustLive(true); }
  }, [pubStatus?.visibility]);
  const [pin, setPin] = useState('');
  // The pincode they pick up from: the one saved from the rates setup, else the office pincode (same rule as AddPrice, inlined
  // so the dashboard does not pull the Excel parser into its bundle). The login token often has no pincode, so ask the profile.
  useEffect(() => {
    let live = true;
    axios.get(`${API_BASE_URL}/api/transporter/auth/me`, { withCredentials: true }).then(({ data }) => {
      const t = data?.transporter;
      if (!t || !live) return;
      const company = t.pincode ? String(t.pincode).replace(/\D/g, '') : '';
      const office = String(t.employeeAddress || '').match(/\b\d{6}\b/)?.[0] ?? '';
      const own = [String(t.pickupPincode || ''), office && office !== company ? office : company || office].find(x => /^\d{6}$/.test(x));
      if (own) setPin(own);
    }).catch(() => { /* stays on the demo origin */ });
    return () => { live = false; };
  }, []);
  const [origin, setOrigin] = useState<{ lat: number; lng: number } | null>(null);
  useEffect(() => {
    let live = true;
    setOrigin(null);
    if (pin) getPincodeCentroid(pin).then(o => { if (live) setOrigin(o); });
    return () => { live = false; };
  }, [pin]);
  const base = useMemo(buildSampleDemand, []);
  // The account's own pincode is the pickup point; Pune is only the demo fallback when there is none (or it is unknown).
  const data = useMemo(() => (origin ? { ...base, origin: { ...origin, city: pin } } : base), [base, origin, pin]);
  const accent = useMemo(accentHex, []);
  const [radius, setRadius] = useState(50);
  const [wide, setWide] = useState(() => window.matchMedia('(min-width: 1024px)').matches);
  useEffect(() => {
    const mq = window.matchMedia('(min-width: 1024px)');
    const on = () => setWide(mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  const reach = useMemo(() => summarise(data, radius), [data, radius]);
  const totalShippers = useMemo(() => data.cells.reduce((s, c) => s + c.shippers, 0), [data]);
  const inReach = useCountUp(reach.shippers);
  const weekly = useCountUp(reach.weekly);
  const share = totalShippers ? Math.round((reach.shippers / totalShippers) * 100) : 0;
  const hostH = useHostViewport(); // the website tells us the exact height left under the header (follows resizes)
  const heroFallback = useMemo(fullScreenHeight, []);
  const heroH = hostH && HOST === 'web' ? `${Math.max(420, hostH)}px` : heroFallback;
  const pct = ((radius - MIN_KM) / (MAX_KM - MIN_KM)) * 100;

  return (
    <div className={HOST === 'standalone' ? 'relative left-1/2 -my-8 w-screen -translate-x-1/2' : ''}>
      {/* The map is the hero. Panel and controls float on it, so the numbers, the radius and the CTA are all in the first screen. */}
      <section className="relative isolate overflow-hidden lg:h-[var(--hero-h)]" style={{ ['--hero-h' as string]: heroH ?? 'clamp(440px, calc(100vh - 330px), 720px)' }}>
        <div className="relative z-0 h-72 lg:absolute lg:inset-0 lg:h-auto">
          <DemandMap data={data} radiusKm={radius} accent={accent} padLeft={wide ? 420 : 16} padBottom={wide ? 100 : 16} className="h-full w-full" />
        </div>

        <div className={`relative z-10 m-3 rounded-2xl p-4 lg:absolute lg:left-4 lg:top-4 lg:m-0 lg:w-[390px] ${GLASS}`}>
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-semibold text-amber-800">Example data</span>
            <span className="text-xs text-slate-500 dark:text-slate-400">Real counts once you are public</span>
          </div>
          <h2 className="mt-2 text-xl font-extrabold leading-tight text-slate-900 dark:text-white">Shippers within reach of {data.origin.city}</h2>
          <div className="mt-3 grid grid-cols-3 gap-2">
            <Stat icon={<Users size={13} />} value={inReach.toLocaleString()} label="Shippers" help={`within ${fmtKm(radius)} km`} />
            <Stat icon={<PackageCheck size={13} />} value={weekly.toLocaleString()} label="Shipments" help="booked a week" />
            <Stat icon={<PieChart size={13} />} value={`${share}%`} label="Of demand" help="you can serve" />
          </div>
          {reach.cities.length > 1 ? (
            <div className="mt-3 flex flex-wrap gap-1.5">
              {reach.cities.slice(0, 4).map(c => (
                <span key={c.city} className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-700 dark:bg-white/10 dark:text-slate-200"><MapPin size={11} />{c.city} · {c.shippers}</span>
              ))}
              {reach.cities.length > 4 && <span className="px-1 py-1 text-xs text-slate-500">+{reach.cities.length - 4} more</span>}
            </div>
          ) : reach.cities.length === 0 && <p className="mt-3 text-sm text-slate-500">Widen the radius to see shippers.</p>}
        </div>

        {/* Dock: dark and nearly opaque so it reads clearly on any map colour; one row, so the map keeps the space. */}
        <div className="relative z-10 m-3 mt-0 grid items-center gap-3 rounded-2xl border border-slate-200/80 bg-[#f4f5f7]/95 p-3.5 text-slate-900 shadow-xl shadow-slate-900/15 backdrop-blur-md dark:border-white/10 dark:bg-[#0d2438]/95 dark:text-white lg:absolute lg:bottom-4 lg:left-1/2 lg:m-0 lg:w-[min(980px,calc(100%-2rem))] lg:-translate-x-1/2 lg:grid-cols-[auto_minmax(0,1fr)_auto] lg:gap-5">
          <div className="flex items-baseline justify-between gap-3 lg:block lg:w-48">
            <label htmlFor="reach" className="text-xs font-medium leading-tight text-slate-600 dark:text-slate-300">How far will you pick up from {data.origin.city}?</label>
            <p className="text-2xl font-black leading-none tabular-nums lg:mt-1">{fmtKm(radius)} <span className="text-sm font-semibold text-slate-500">km</span></p>
          </div>
          <div className="flex items-center gap-4">
            <input
              id="reach" type="range" min={MIN_KM} max={MAX_KM} step={STEP_KM} value={radius}
              onChange={e => setRadius(Math.round(Number(e.target.value) * 10) / 10)}
              aria-valuetext={`${fmtKm(radius)} kilometres`}
              style={{ background: `linear-gradient(to right, ${accent} ${pct}%, rgba(100,116,139,0.28) ${pct}%)` }}
              className="h-1.5 w-full min-w-0 cursor-pointer appearance-none rounded-full outline-none focus-visible:ring-2 focus-visible:ring-blue-500 [&::-moz-range-thumb]:h-5 [&::-moz-range-thumb]:w-5 [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:border-2 [&::-moz-range-thumb]:border-white [&::-moz-range-thumb]:bg-[var(--a600,#7c3aed)] [&::-webkit-slider-thumb]:h-5 [&::-webkit-slider-thumb]:w-5 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:border-2 [&::-webkit-slider-thumb]:border-white [&::-webkit-slider-thumb]:bg-[var(--a600,#7c3aed)] [&::-webkit-slider-thumb]:shadow-lg"
            />
            <div className="flex flex-none gap-1.5 text-xs">
              {[25, 50, 100].map(k => (
                <button key={k} type="button" onClick={() => setRadius(k)}
                  className={`rounded-full px-2.5 py-1 font-semibold transition ${radius === k ? 'bg-[var(--a600,#7c3aed)] text-white' : 'bg-white text-slate-700 ring-1 ring-slate-200 hover:bg-slate-50 dark:bg-white/10 dark:text-slate-200 dark:ring-0 dark:hover:bg-white/20'}`}>{k} km</button>
              ))}
            </div>
          </div>
          {choosing && (
            <button type="button" onClick={() => (needsSetup && kycLocked ? navigate(setupPath, { state: { publish: true } }) : setPopup(true))}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-[var(--a600,#7c3aed)] px-5 py-2.5 font-bold text-white shadow-lg transition hover:opacity-90 active:scale-[0.98]">
              <span className="text-left leading-tight">Go public, reach {reach.shippers.toLocaleString()} shippers<span className="block text-xs font-medium opacity-80">{underReview ? 'KYC under review' : `within ${fmtKm(radius)} km of ${data.origin.city}`}</span></span> <ArrowRight size={18} />
            </button>
          )}
          {pubStatus?.eligible && !choosing && <p className="font-bold text-emerald-700 dark:text-emerald-300">{pubStatus.visibility === 'public' ? "You're live" : 'Goes live once KYC is verified'}</p>}
        </div>
      </section>
      {(celebrate || justLive || (!!pubStatus?.eligible && popup)) && (
        <GoLiveChoices accountType={pubStatus?.accountType ?? 'business'} kycLocked={kycLocked} underReview={underReview} done={celebrate ?? (choosing ? undefined : pubStatus!.visibility as 'public' | 'pending_public')} already={!celebrate && !justLive && !choosing}
          onClose={() => { closePopup(); setJustLive(false); if (celebrate) navigate('.', { replace: true, state: null }); }}
          onNeedKyc={() => { setPopup(false); openKyc(); }} />
      )}
    </div>
  );
};

export default DashboardPage;
