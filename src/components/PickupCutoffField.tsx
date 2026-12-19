import React from 'react';
import TimeField from './TimeField';

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

// "Book by" time for a same-day pickup (after it, shippers are asked to pick tomorrow or later) and the weekly off.
// Renders two rows of the pickup settings table.
const PickupCutoffField: React.FC<{ value: string | undefined; onChange: (v: string) => void; openAt?: string; onOpenAt?: (v: string) => void; closedDays: number[] | undefined; onClosedDays: (v: number[]) => void }> = ({ value, onChange, openAt, onOpenAt, closedDays = [], onClosedDays }) => (
  <>
    {onOpenAt && (
      <div className="grid items-center gap-x-3 gap-y-1 px-3 py-2 sm:grid-cols-[11rem_minmax(0,1fr)]">
        <label htmlFor="pickupOpen" className="text-sm font-semibold text-slate-700 dark:text-white">Office hours: opens at</label>
        <div className="flex items-center gap-2">
          <TimeField id="pickupOpen" label="Office opens" defaultPeriod="AM" value={openAt} onChange={onOpenAt} />
          <span className="text-xs text-slate-500 dark:text-[#8fb0cf]">closes at the time below</span>
        </div>
      </div>
    )}
    <div className="grid items-center gap-x-3 gap-y-1 px-3 py-2 sm:grid-cols-[11rem_minmax(0,1fr)]">
      <label htmlFor="pickupCutoff" className="text-sm font-semibold text-slate-700 dark:text-white">Office closes / last same-day pickup</label>
      <div className="flex items-center gap-2">
        <TimeField id="pickupCutoff" label="Office closes" defaultPeriod="PM" value={value} onChange={onChange} />
        {!value && <span className="text-xs text-slate-500 dark:text-[#8fb0cf]">Any time</span>}
      </div>
    </div>
    <div className="grid items-center gap-x-3 gap-y-1 px-3 py-2 sm:grid-cols-[11rem_minmax(0,1fr)]">
      <span className="text-sm font-semibold text-slate-700 dark:text-white">No pickups on</span>
      <div className="flex flex-wrap gap-1.5">
        {DAYS.map((name, d) => {
          const off = closedDays.includes(d);
          return (
            <button key={name} type="button" aria-pressed={off} onClick={() => onClosedDays(off ? closedDays.filter((x) => x !== d) : [...closedDays, d].sort())}
              className={`rounded-lg border px-2.5 py-1 text-xs font-semibold ${off ? 'border-red-300 bg-red-50 text-red-700' : 'border-slate-300 bg-white text-slate-600 dark:border-[#1d3f5c] dark:bg-[#0d2438] dark:text-[#8fb0cf]'}`}>{name}</button>
          );
        })}
      </div>
    </div>
  </>
);

export default PickupCutoffField;
