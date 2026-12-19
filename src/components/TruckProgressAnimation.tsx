// Friendly "reading your documents" loader — the same truck-on-a-road animation
// the shipper Add Vendor shows (freight-compare-frontend/src/pages/AddVendor.tsx,
// TruckProgressAnimation), so transporters never see the raw extraction log.
// Unlike that copy it paces itself: the bar eases toward 99% against a wall
// clock (extraction reports no real progress) and never visibly stalls.
import React, { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { PackageSearch, ScanSearch, Boxes, Sparkles } from 'lucide-react';
import { useModalIframePin } from '../hooks/useModalIframePin';

const STAGES = [
  { upTo: 20, label: 'Reading your documents…', icon: PackageSearch },
  { upTo: 45, label: 'Scanning rate cards & charges…', icon: ScanSearch },
  { upTo: 75, label: 'Mapping zones & pincodes…', icon: Boxes },
  { upTo: 100, label: 'Putting it all together…', icon: Sparkles },
];

const TruckSVG: React.FC<{ className?: string; violet?: boolean }> = ({ className, violet }) => {
  const k = violet ? { a: '#7c3aed', b: '#6d28d9', c: '#ddd6fe', d: '#4c1d95', e: '#ede9fe' } : { a: '#2563eb', b: '#1d4ed8', c: '#bfdbfe', d: '#1e3a8a', e: '#dbeafe' };
  return (
  <svg viewBox="0 0 64 40" fill="none" xmlns="http://www.w3.org/2000/svg" className={className}>
    <rect x="2" y="6" width="36" height="20" rx="2" fill={k.a} />
    <rect x="5" y="9" width="30" height="6" rx="1" fill={k.c} opacity="0.9" />
    <path d="M38 14 H50 C52 14 53 15 54 17 L58 23 C58.6 24 58 25 57 25 H38 Z" fill={k.b} />
    <path d="M50 16 L53.5 16 L56.2 21 H50 Z" fill={k.e} />
    <rect x="2" y="26" width="58" height="2.5" fill={k.d} />
    <circle cx="13" cy="32" r="5.5" fill="#0f172a" />
    <circle cx="13" cy="32" r="2.4" fill="#cbd5e1" />
    <circle cx="48" cy="32" r="5.5" fill="#0f172a" />
    <circle cx="48" cy="32" r="2.4" fill="#cbd5e1" />
  </svg>
  );
};

// popup = a centred white card over a dimmed page (the guided onboarding): all white, only the truck and the progress keep the brand colour.
const TruckProgressAnimation: React.FC<{ expectedMs?: number; violet?: boolean; popup?: boolean; message?: string }> = ({ expectedMs = 90000, violet, popup, message }) => {
  const pin = useModalIframePin(!!popup); // keeps the pop-up on the visible screen inside the auto-height iframe
  // violet = the guided onboarding's page colour; default stays blue for the other screens that use this loader.
  // Both class strings are written out in full: Tailwind only keeps class names it can read in the source.
  const c = (blue: string, purple: string) => (violet ? purple : blue);
  const main = violet ? '#7c3aed' : '#2563eb';
  const ringBg = violet ? 'rgba(124,58,237,0.15)' : 'rgba(37,99,235,0.15)';
  const [progress, setProgress] = useState(2);
  useEffect(() => {
    const startedAt = Date.now();
    const id = setInterval(() => {
      const elapsed = Date.now() - startedAt;
      // Fast start, slows down, creeps toward 99% even if it overruns.
      const pct = Math.min(99, (1 - Math.exp(-elapsed / expectedMs)) * 97 + (elapsed / expectedMs) * 2);
      setProgress((prev) => Math.max(prev, pct));
    }, 250);
    return () => clearInterval(id);
  }, [expectedMs]);

  const stage = STAGES.find((s) => progress <= s.upTo) || STAGES[STAGES.length - 1];
  const StageIcon = stage.icon;
  const pct = Math.round(progress);
  const RING_R = 26;
  const RING_C = 2 * Math.PI * RING_R;

  const label = (
    <AnimatePresence mode="wait">
      <motion.div
        key={stage.label}
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: -8 }}
        transition={{ duration: 0.3 }}
        className="flex items-center gap-2 text-sm font-bold text-slate-700 dark:text-slate-100"
      >
        <StageIcon className={c("w-4 h-4 text-blue-500 shrink-0", "w-4 h-4 text-violet-500 shrink-0")} />
        <span className="truncate">{stage.label}</span>
      </motion.div>
    </AnimatePresence>
  );
  if (popup) {
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" style={pin} role="alertdialog" aria-modal="true" aria-busy="true" aria-label={message || stage.label}>
        <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl dark:bg-[#0b1b2b]">
          {message && <p className="mb-4 text-base font-extrabold text-slate-900 dark:text-white">{message}</p>}
          <div className="flex items-center gap-5">
            <div className="relative h-20 w-20 shrink-0">
              <svg viewBox="0 0 60 60" className="h-20 w-20 -rotate-90">
                <circle cx="30" cy="30" r={RING_R} fill="none" stroke="#f1f5f9" strokeWidth="5" />
                <motion.circle cx="30" cy="30" r={RING_R} fill="none" stroke={main} strokeWidth="5" strokeLinecap="round" strokeDasharray={RING_C}
                  animate={{ strokeDashoffset: RING_C - (pct / 100) * RING_C }} transition={{ duration: 0.4, ease: 'easeOut' }} />
              </svg>
              <div className="absolute inset-0 flex items-center justify-center"><span className="text-lg font-black tabular-nums text-slate-900 dark:text-white">{pct}%</span></div>
            </div>
            <div className="min-w-0 flex-1">
              {label}
              <div className="relative mt-3 h-9">
                <div className="absolute bottom-2 left-0 right-0 h-2 overflow-hidden rounded-full bg-slate-100 dark:bg-white/10">
                  <motion.div className="h-full rounded-full" style={{ background: main }} animate={{ width: `${pct}%` }} transition={{ duration: 0.4, ease: 'easeOut' }} />
                </div>
                <motion.div className="absolute bottom-1" animate={{ left: `calc(${pct}% - 18px)` }} transition={{ duration: 0.4, ease: 'easeOut' }}>
                  <motion.div animate={{ y: [0, -1.5, 0] }} transition={{ duration: 0.5, repeat: Infinity, ease: 'easeInOut' }}>
                    <TruckSVG violet={violet} className="h-7 w-11" />
                  </motion.div>
                </motion.div>
              </div>
            </div>
          </div>
          <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">This can take a minute or two. Keep this page open.</p>
        </div>
      </div>
    );
  }

  return (
    <div className={c("relative rounded-2xl border border-blue-100 dark:border-blue-900/50 bg-gradient-to-br from-white via-blue-50 to-white dark:from-[#0d1b2e] dark:via-[#10233d] dark:to-[#0d1b2e] p-5 overflow-hidden", "relative rounded-2xl border border-violet-100 dark:border-violet-900/50 bg-gradient-to-br from-white via-violet-50 to-white dark:from-[#0d1b2e] dark:via-[#10233d] dark:to-[#0d1b2e] p-5 overflow-hidden")}>
      <motion.div
        className={c("absolute -top-10 -left-10 w-40 h-40 rounded-full bg-blue-200/40 dark:bg-blue-500/15 blur-3xl", "absolute -top-10 -left-10 w-40 h-40 rounded-full bg-violet-200/40 dark:bg-violet-500/15 blur-3xl")}
        animate={{ x: [0, 30, 0], y: [0, 20, 0] }}
        transition={{ duration: 8, repeat: Infinity, ease: 'easeInOut' }}
      />
      <div className="relative z-10 flex items-center gap-5">
        <div className="relative w-20 h-20 shrink-0">
          <svg viewBox="0 0 60 60" className="w-20 h-20 -rotate-90">
            <circle cx="30" cy="30" r={RING_R} fill="none" stroke={ringBg} strokeWidth="5" />
            <motion.circle
              cx="30" cy="30" r={RING_R} fill="none" stroke={main} strokeWidth="5" strokeLinecap="round"
              strokeDasharray={RING_C}
              animate={{ strokeDashoffset: RING_C - (pct / 100) * RING_C }}
              transition={{ duration: 0.4, ease: 'easeOut' }}
            />
          </svg>
          <div className="absolute inset-0 flex items-center justify-center">
            <span className={c("text-lg font-black text-blue-600 dark:text-blue-300 tabular-nums", "text-lg font-black text-violet-600 dark:text-violet-300 tabular-nums")}>{pct}%</span>
          </div>
        </div>

        <div className="flex-1 min-w-0">
          <AnimatePresence mode="wait">
            <motion.div
              key={stage.label}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.3 }}
              className="flex items-center gap-2 text-sm font-bold text-slate-700 dark:text-slate-100"
            >
              <StageIcon className={c("w-4 h-4 text-blue-500 shrink-0", "w-4 h-4 text-violet-500 shrink-0")} />
              <span className="truncate">{stage.label}</span>
            </motion.div>
          </AnimatePresence>

          <div className="relative h-9 mt-3">
            <div className={c("absolute bottom-2 left-0 right-0 h-2 rounded-full bg-blue-100 dark:bg-blue-950/70 overflow-hidden", "absolute bottom-2 left-0 right-0 h-2 rounded-full bg-violet-100 dark:bg-violet-950/70 overflow-hidden")}>
              <motion.div
                className={c("h-full bg-gradient-to-r from-blue-400 via-blue-600 to-blue-700", "h-full bg-gradient-to-r from-violet-400 via-violet-600 to-violet-700")}
                animate={{ width: `${pct}%` }}
                transition={{ duration: 0.4, ease: 'easeOut' }}
              />
            </div>
            <motion.div className="absolute bottom-1" animate={{ left: `calc(${pct}% - 18px)` }} transition={{ duration: 0.4, ease: 'easeOut' }}>
              <motion.div animate={{ y: [0, -1.5, 0] }} transition={{ duration: 0.5, repeat: Infinity, ease: 'easeInOut' }}>
                <TruckSVG violet={violet} className="w-11 h-7 drop-shadow-lg" />
              </motion.div>
            </motion.div>
          </div>
        </div>
      </div>
      <p className="relative z-10 mt-3 text-xs text-slate-400">
        This can take a minute or two — keep this page open while we read your files.
      </p>
    </div>
  );
};

export default TruckProgressAnimation;
