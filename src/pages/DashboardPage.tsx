import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { ArrowRight, MapPin, Users, PackageCheck, Truck, Sparkles } from 'lucide-react';
import { buildSampleDemand, summarise } from '../lib/demandSample';

import DemandMapIndia from '../components/demand/DemandMapIndia';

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
    <div className="flex items-center gap-2 text-[color:var(--a600,#7c3aed)]">{icon}<span className="text-xs font-bold uppercase tracking-wider">{label}</span></div>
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
        <Link to="/bookings" className="inline-flex items-center gap-1.5 text-sm font-semibold text-[color:var(--a600,#7c3aed)] hover:underline">Go to Bookings <ArrowRight size={14} /></Link>
      </div>

      {/* Hero: India as a light backdrop; the live numbers sit on top so they stay in view while the radius is dragged. */}
      <section className="relative isolate overflow-hidden rounded-3xl border border-slate-200 bg-gradient-to-br from-white to-indigo-50/60 dark:border-[#1d3f5c] dark:from-[#0d2438] dark:to-[#0a1b2b]">
        <div className="relative isolate grid gap-4 p-4 sm:p-6 lg:grid-cols-[minmax(0,420px)_1fr] lg:min-h-[560px]">
          <DemandMapIndia data={data} radiusKm={radius} accent={accent} className="pointer-events-none absolute inset-y-0 right-0 -z-10 h-full w-full p-3 opacity-90 lg:w-[68%]" />
          <div className="flex flex-col gap-4">
            <div>
              <p className="inline-flex items-center gap-1.5 rounded-full bg-indigo-50 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-[color:var(--a600,#7c3aed)] dark:bg-white/10"><Sparkles size={12} /> Shipper demand near you</p>
              <p className="mt-3 text-lg font-bold leading-snug text-slate-900 dark:text-white"><span className="text-3xl font-black tabular-nums">{total.toLocaleString()}+</span> shippers are looking for a transporter like you.</p>
              <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">Right now only your inviting shipper sees you.</p>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <Stat icon={<Users size={14} />} value={inReach.toLocaleString()} label="Shippers in reach" help={`within ${radius.toLocaleString()} km of ${data.origin.city}`} />
              <Stat icon={<PackageCheck size={14} />} value={weekly.toLocaleString()} label="Shipments a week" help="booked by those shippers" />
              <Stat icon={<MapPin size={14} />} value={String(reach.cities.length)} label="Cities covered" help="in your pickup radius" />
              <Stat icon={<Truck size={14} />} value={`${totalShippers ? Math.round((reach.shippers / totalShippers) * 100) : 0}%`} label="Of all demand" help="you can serve today" />
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white/80 p-4 backdrop-blur dark:border-[#1d3f5c] dark:bg-[#0d2438]/80">
              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">Customers in reach</p>
              <ul className="mt-2 space-y-1.5">
                <AnimatePresence initial={false}>
                  {reach.cities.slice(0, 4).map(c => (
                    <motion.li key={c.city} layout initial={{ opacity: 0, x: 12 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 12 }} className="flex items-center justify-between text-sm text-slate-800 dark:text-slate-100">
                      <span className="flex items-center gap-1.5"><MapPin size={12} className="text-[color:var(--a600,#7c3aed)]" />{c.city}</span>
                      <span className="font-bold tabular-nums">{c.shippers}</span>
                    </motion.li>
                  ))}
                </AnimatePresence>
                {reach.cities.length === 0 && <li className="text-sm text-slate-500">Widen the radius to see shippers.</li>}
              </ul>
              {reach.cities.length > 4 && <p className="mt-2 text-xs text-slate-500">+ {reach.cities.length - 4} more cities</p>}
            </div>
          </div>
        </div>

        <div className="grid items-center gap-3 border-t border-slate-200/80 bg-white/70 p-4 backdrop-blur dark:border-[#1d3f5c] dark:bg-[#0d2438]/70 sm:px-6 lg:grid-cols-[minmax(0,1fr)_auto]">
          <div>
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <label htmlFor="reach" className="text-sm font-bold text-slate-900 dark:text-white">How far will you pick up from {data.origin.city}?</label>
              <span className="text-2xl font-black tabular-nums text-slate-900 dark:text-white">{radius.toLocaleString()} <span className="text-sm font-semibold text-slate-500">km</span></span>
            </div>
            <input
              id="reach" type="range" min={MIN_KM} max={MAX_KM} step={10} value={radius}
              onChange={e => setRadius(Number(e.target.value))}
              aria-valuetext={`${radius} kilometres`}
              style={{ background: `linear-gradient(to right, ${accent} ${pct}%, rgba(100,116,139,0.25) ${pct}%)` }}
              className="mt-3 h-2 w-full cursor-pointer appearance-none rounded-full outline-none focus-visible:ring-2 focus-visible:ring-blue-500 [&::-moz-range-thumb]:h-5 [&::-moz-range-thumb]:w-5 [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:border-2 [&::-moz-range-thumb]:border-white [&::-moz-range-thumb]:bg-[var(--a600,#7c3aed)] [&::-webkit-slider-thumb]:h-5 [&::-webkit-slider-thumb]:w-5 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:border-2 [&::-webkit-slider-thumb]:border-white [&::-webkit-slider-thumb]:bg-[var(--a600,#7c3aed)] [&::-webkit-slider-thumb]:shadow-lg"
            />
            <div className="mt-1 flex justify-between text-[11px] text-slate-500"><span>{MIN_KM} km</span><span>{MAX_KM.toLocaleString()} km</span></div>
          </div>
          <Link to="/go-public" className="inline-flex items-center justify-center gap-2 rounded-xl bg-[var(--a600,#7c3aed)] px-6 py-3 text-base font-bold text-white shadow-lg shadow-lg transition hover:opacity-90 active:scale-[0.98]">
            Request to go public <ArrowRight size={18} />
          </Link>
        </div>
      </section>

      <p className="text-center text-[11px] text-slate-400">Sample data for demonstration only, not real shippers. Real counts replace it once you are public.</p>
    </div>
  );
};

export default DashboardPage;
