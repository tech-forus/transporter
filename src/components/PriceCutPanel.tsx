import React, { useEffect, useState } from 'react';
import axios from 'axios';
import { TrendingDown } from 'lucide-react';
import { API_BASE_URL } from '../config/apiConfig';

export const MAX_CUT = 10;
export const CUT_STEP = 0.1;

interface Insight { searches: number; curve: number[] | null }

/** Share of searches (0-100) where this carrier would be #1 after a `cut` % price cut. */
export function firstShare(i: Insight | null, cut: number): number | null {
  if (!i?.curve || !i.searches) return null;
  const idx = Math.min(i.curve.length - 1, Math.max(0, Math.round(cut / CUT_STEP)));
  return Math.round((i.curve[idx] / i.searches) * 100);
}

// "Cut your zone rates to rank higher": a slider that rescales the zone table on the page (live), plus an
// estimate of how often that would put the carrier first in shippers' searches. Counts only; no competitor data.
const PriceCutPanel: React.FC<{ linkId?: string | null; cut: number; onCut: (c: number) => void; onReset: () => void }> = ({ linkId, cut, onCut, onReset }) => {
  const [insight, setInsight] = useState<Insight | null>(null);
  useEffect(() => {
    let live = true;
    axios.get(`${API_BASE_URL}/api/transporter/price/me/rank-insight`, { params: linkId ? { linkId } : {} })
      .then((r) => { if (live) setInsight(r.data.data); }).catch(() => { /* panel just shows the slider */ });
    return () => { live = false; };
  }, [linkId]);

  const now = firstShare(insight, 0);
  const then = firstShare(insight, cut);
  const pct = (cut / MAX_CUT) * 100;
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <span className="flex items-center gap-2 text-sm font-bold text-slate-900"><TrendingDown size={16} className="text-[var(--a600,#7c3aed)]" /> Rank higher: cut your zone rates</span>
        <span className="ml-auto text-lg font-black text-slate-900">{cut > 0 ? `−${cut.toFixed(1)}%` : '0%'}</span>
        {cut > 0 && <button type="button" onClick={onReset} className="text-xs font-bold text-slate-500 underline underline-offset-2">Reset</button>}
      </div>
      <input
        type="range" min={0} max={MAX_CUT} step={CUT_STEP} value={cut} aria-label="Cut zone rates by percent"
        onChange={(e) => onCut(Math.round(Number(e.target.value) * 10) / 10)}
        style={{ background: `linear-gradient(to right, var(--a600,#7c3aed) ${pct}%, rgba(100,116,139,0.28) ${pct}%)` }}
        className="mt-3 h-1.5 w-full cursor-pointer appearance-none rounded-full outline-none [&::-webkit-slider-thumb]:h-5 [&::-webkit-slider-thumb]:w-5 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:border-2 [&::-webkit-slider-thumb]:border-white [&::-webkit-slider-thumb]:bg-[var(--a600,#7c3aed)] [&::-webkit-slider-thumb]:shadow [&::-moz-range-thumb]:h-5 [&::-moz-range-thumb]:w-5 [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:border-2 [&::-moz-range-thumb]:border-white [&::-moz-range-thumb]:bg-[var(--a600,#7c3aed)]"
      />
      <p className="mt-2 text-sm text-slate-700">
        {then !== null && now !== null
          ? <>You would be <b>#1 in about {then}%</b> of searches{cut > 0 ? <> (today {now}%)</> : ''}.</>
          : 'Not enough searches yet to estimate. You can still lower your rates.'}
      </p>
      <p className="mt-0.5 text-xs text-slate-500">
        Drag to see every zone rate change below. You can still edit any cell.{then !== null && ' Estimate from your last 90 days of searches; fixed fees do not change, so the real effect is a little smaller.'}
      </p>
    </div>
  );
};

export default PriceCutPanel;
