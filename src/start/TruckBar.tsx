// The strip at the top while documents are read: a truck on a road, then one line saying what to do next. App only.
import React, { useEffect, useState } from 'react';
import { ChevronRight } from 'lucide-react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useJob } from './job';

const EXPECTED = 60; // seconds; the bar slows down near the end instead of stopping
export const share = (seconds: number) => Math.min(96, Math.max(4, 100 * (1 - Math.exp((-2.2 * seconds) / EXPECTED))));

export const Truck: React.FC<{ className?: string }> = ({ className }) => (
  <svg viewBox="0 0 60 36" className={className} aria-hidden="true">
    <rect x="1" y="4" width="35" height="21" rx="3" fill="#fbbf24" />
    <path d="M38 11h10c2 0 3 .8 4 2.300l5 7.200c.600 1 1 2 1 3V25H38z" fill="#fbbf24" />
    <path d="M42 14h6l4 6H42z" fill="#fff" opacity=".85" />
    <circle cx="12" cy="28" r="5" fill="#0f172a" /><circle cx="12" cy="28" r="2" fill="#cbd5e1" />
    <circle cx="47" cy="28" r="5" fill="#0f172a" /><circle cx="47" cy="28" r="2" fill="#cbd5e1" />
  </svg>
);

export const TruckBar: React.FC<{ always?: boolean }> = ({ always }) => {
  const { job } = useJob();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [now, setNow] = useState(Date.now());
  const reading = job?.status === 'reading';
  useEffect(() => { if (!reading) return; const t = setInterval(() => setNow(Date.now()), 500); return () => clearInterval(t); }, [reading]);
  // Until the rates are saved there is always a way back to them, also when it was put off or our team is finishing it.
  const shown = job && (['reading', 'questions', 'review'].includes(job.status) || (!always && !!job.needRates && ['none', 'help'].includes(job.status)));
  if (!job || !shown || /^\/addprice/.test(pathname)) return null;
  if (pathname === '/start' && !always) return null; // the start page shows its own
  const pct = reading ? share((now - new Date(job.startedAt || now).getTime()) / 1000) : job.status === 'none' ? 0 : job.status === 'help' ? 60 : 100;
  const n = job.questions?.length || 0;
  const text = reading ? 'Reading your documents' : job.status === 'questions' ? `${n} quick question${n === 1 ? '' : 's'} about your rates` : job.status === 'none' ? 'Add your rate card to get bookings' : job.status === 'help' ? 'Our team is finishing your rates' : 'Your rates are ready to check';
  const body = (
    <>
      <div className="flex items-center justify-between gap-2 text-[13px] font-semibold text-slate-800 dark:text-slate-100">
        <span>{text}</span>
        {!reading && !always && <span className="inline-flex shrink-0 items-center text-amber-700 dark:text-amber-300">Open <ChevronRight size={16} /></span>}
        {reading && <span className="shrink-0 text-xs font-medium text-slate-500 dark:text-[#8fb0cf]">about a minute</span>}
      </div>
      <div className="relative mt-1 h-6" role="progressbar" aria-label={text} aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100}>
        <div className="absolute inset-x-0 bottom-0 h-1 rounded-full bg-slate-200 dark:bg-white/15" />
        <div className="absolute bottom-0 left-0 h-1 rounded-full bg-amber-400 transition-[width] duration-500 ease-linear motion-reduce:transition-none" style={{ width: `${pct}%` }} />
        <div className="absolute bottom-1 transition-[left] duration-500 ease-linear motion-reduce:transition-none" style={{ left: `calc((100% - 32px) * ${pct / 100})` }}><Truck className="h-5 w-8" /></div>
      </div>
    </>
  );
  const box = 'sticky top-0 z-30 block w-full border-b border-slate-200 bg-white px-4 pb-2.5 pt-2 text-left dark:border-[#1d3f5c] dark:bg-[#0b1b2b]';
  return always ? <div className={box}>{body}</div> : <button type="button" className={box} onClick={() => navigate('/start')}>{body}</button>;
};
