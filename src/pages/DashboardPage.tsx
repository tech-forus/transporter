import React, { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { ArrowRight, MapPin, Users, PackageCheck, Truck, Sparkles } from 'lucide-react';
import { buildSampleDemand, summarise } from '../lib/demandSample';

// three.js is ~600 KB: load it only when this page opens.
const DemandMap3D = lazy(() => import('../components/demand/DemandMap3D'));

const MIN_KM = 50, MAX_KM = 1500;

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

const Stat: React.FC<{ icon: React.ReactNode; value: string; label: string; help: string }> = ({ icon, value, label, help }) => (
  <div className="rounded-2xl border border-slate-200 dark:border-[#1d3f5c] bg-white dark:bg-[#0d2438] p-4">
    <div className="flex items-center gap-2 text-blue-600 dark:text-blue-400">{icon}<span className="text-xs font-bold uppercase tracking-wider">{label}</span></div>
    <p className="mt-2 text-3xl font-black tabular-nums text-slate-900 dark:text-white">{value}</p>
    <p className="text-xs text-slate-500 dark:text-slate-400">{help}</p>
  </div>
);

const DashboardPage: React.FC = () => {
  const data = useMemo(buildSampleDemand, []);
  const accent = useMemo(accentHex, []);
  const [radius, setRadius] = useState(350);
  const reach = useMemo(() => summarise(data, radius), [data, radius]);
  const totalShippers = useMemo(() => data.cells.reduce((s, c) => s + c.shippers, 0), [data]);
  const inReach = useCountUp(reach.shippers);
  const weekly = useCountUp(reach.weekly);
  const total = useCountUp(totalShippers);
  const pct = ((radius - MIN_KM) / (MAX_KM - MIN_KM)) * 100;

  return (
    <div className="mx-auto max-w-7xl space-y-4 p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <h1 className="text-2xl font-black text-slate-900 dark:text-white">Dashboard</h1>
          <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-amber-800">Sample data</span>
        </div>
        <Link to="/bookings" className="inline-flex items-center gap-1.5 text-sm font-semibold text-blue-600 hover:underline dark:text-blue-400">Go to Bookings <ArrowRight size={14} /></Link>
      </div>

      {/* Hero: the map is always dark (like a control room); the accent colour comes from the site theme. */}
      <section className="relative isolate overflow-hidden rounded-3xl bg-[#0a0618] ring-1 ring-white/10">
        <Suspense fallback={<div className="h-[560px] animate-pulse" />}>
          <DemandMap3D data={data} radiusKm={radius} accent={accent} className="h-[420px] sm:h-[560px] lg:h-[620px]" />
        </Suspense>
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top_left,rgba(10,6,24,0.85),transparent_55%),linear-gradient(to_top,rgba(10,6,24,0.9),transparent_35%)]" />

        <div className="pointer-events-none absolute left-4 top-4 max-w-md sm:left-8 sm:top-8">
          <p className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-white/80 backdrop-blur"><Sparkles size={12} /> Live shipper demand</p>
          <p className="mt-3 text-5xl font-black leading-none tabular-nums text-white sm:text-6xl">{total.toLocaleString()}<span className="text-amber-300">+</span></p>
          <p className="mt-2 text-lg font-semibold text-white/90">shippers are waiting for a transporter like you.</p>
          <p className="mt-1 text-sm text-white/60">Right now only your inviting shipper sees you.</p>
        </div>

        <div className="pointer-events-auto absolute right-4 top-4 hidden w-72 rounded-2xl bg-white/[0.07] p-4 text-white ring-1 ring-white/15 backdrop-blur-md md:block sm:right-8 sm:top-8">
          <p className="text-[11px] font-bold uppercase tracking-wider text-white/60">Customers in reach</p>
          <ul className="mt-2 space-y-1.5">
            <AnimatePresence initial={false}>
              {reach.cities.slice(0, 5).map(c => (
                <motion.li key={c.city} layout initial={{ opacity: 0, x: 12 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 12 }} className="flex items-center justify-between text-sm">
                  <span className="flex items-center gap-1.5"><MapPin size={12} className="text-amber-300" />{c.city}</span>
                  <span className="font-bold tabular-nums">{c.shippers}</span>
                </motion.li>
              ))}
            </AnimatePresence>
            {reach.cities.length === 0 && <li className="text-sm text-white/60">Widen the radius to see shippers.</li>}
          </ul>
          {reach.cities.length > 5 && <p className="mt-2 text-xs text-white/50">+ {reach.cities.length - 5} more cities</p>}
        </div>

        <div className="absolute inset-x-4 bottom-4 sm:inset-x-8 sm:bottom-8">
          <div className="grid items-end gap-4 lg:grid-cols-[minmax(0,1fr)_auto]">
            <div className="rounded-2xl bg-white/[0.07] p-4 text-white ring-1 ring-white/15 backdrop-blur-md">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <label htmlFor="reach" className="text-sm font-bold">How far will you pick up from {data.origin.city}?</label>
                <span className="text-2xl font-black tabular-nums">{radius.toLocaleString()} <span className="text-sm font-semibold text-white/60">km</span></span>
              </div>
              <input
                id="reach" type="range" min={MIN_KM} max={MAX_KM} step={10} value={radius}
                onChange={e => setRadius(Number(e.target.value))}
                aria-valuetext={`${radius} kilometres`}
                style={{ background: `linear-gradient(to right, ${accent} ${pct}%, rgba(255,255,255,0.18) ${pct}%)` }}
                className="mt-3 h-2 w-full cursor-pointer appearance-none rounded-full outline-none focus-visible:ring-2 focus-visible:ring-white/60 [&::-moz-range-thumb]:h-5 [&::-moz-range-thumb]:w-5 [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:border-0 [&::-moz-range-thumb]:bg-white [&::-webkit-slider-thumb]:h-5 [&::-webkit-slider-thumb]:w-5 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-white [&::-webkit-slider-thumb]:shadow-lg"
              />
              <div className="mt-1 flex justify-between text-[11px] text-white/50"><span>{MIN_KM} km</span><span>Drag, then rotate the map</span><span>{MAX_KM.toLocaleString()} km</span></div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Link to="/go-public" className="inline-flex items-center gap-2 rounded-xl bg-white px-6 py-3 text-base font-black text-slate-900 shadow-xl shadow-black/30 transition hover:scale-[1.02] active:scale-[0.98]">
                Request to go public <ArrowRight size={18} />
              </Link>
            </div>
          </div>
        </div>
      </section>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat icon={<Users size={14} />} value={inReach.toLocaleString()} label="Shippers in reach" help={`within ${radius.toLocaleString()} km of ${data.origin.city}`} />
        <Stat icon={<PackageCheck size={14} />} value={weekly.toLocaleString()} label="Shipments a week" help="booked by those shippers" />
        <Stat icon={<MapPin size={14} />} value={String(reach.cities.length)} label="Cities covered" help="in your pickup radius" />
        <Stat icon={<Truck size={14} />} value={`${totalShippers ? Math.round((reach.shippers / totalShippers) * 100) : 0}%`} label="Of all demand" help="you can serve today" />
      </div>
      <p className="text-center text-[11px] text-slate-400">Sample data for demonstration. Real shipper counts replace it once you are public.</p>
    </div>
  );
};

export default DashboardPage;
