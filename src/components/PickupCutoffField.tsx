import React from 'react';
import { Clock } from 'lucide-react';

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

// "Book by" time for a same-day pickup (after it, shippers are asked to pick tomorrow or later) and the weekly off.
const PickupCutoffField: React.FC<{ value: string | undefined; onChange: (v: string) => void; closedDays: number[] | undefined; onClosedDays: (v: number[]) => void }> = ({ value, onChange, closedDays = [], onClosedDays }) => (
  <div className="mb-4 rounded-xl border-2 border-slate-200 dark:border-[#1d3f5c] p-4">
    <label className="flex flex-wrap items-center gap-3 text-sm font-bold text-slate-900 dark:text-white">
      <Clock size={16} className="text-blue-600 shrink-0" /> Book by this time for a same-day pickup
      <input type="time" value={value || ''} onChange={(e) => onChange(e.target.value)} className="rounded-lg border border-slate-300 dark:border-[#1d3f5c] bg-white dark:bg-[#0d2438] px-3 py-1.5 text-sm font-medium" />
    </label>
    <p className="mt-2 text-xs text-slate-500 dark:text-[#8fb0cf]">Leave it empty if you can pick up the same day at any time.</p>
    <div className="mt-3 flex flex-wrap items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
      No pickups on
      {DAYS.map((name, d) => {
        const off = closedDays.includes(d);
        return (
          <button key={name} type="button" aria-pressed={off} onClick={() => onClosedDays(off ? closedDays.filter((x) => x !== d) : [...closedDays, d].sort())}
            className={`rounded-lg border px-2.5 py-1 text-xs font-semibold ${off ? 'border-red-300 bg-red-50 text-red-700' : 'border-slate-300 bg-white text-slate-600 dark:border-[#1d3f5c] dark:bg-[#0d2438] dark:text-[#8fb0cf]'}`}>{name}</button>
        );
      })}
    </div>
  </div>
);

export default PickupCutoffField;
