import React from 'react';
import { RotateCcw } from 'lucide-react';

interface Props {
  value: boolean | undefined;
  onChange: (v: boolean) => void;
}

// Reverse pickup = collecting goods from the shipper's customer (returns). Yes puts the carrier in shippers' "reverse pickup"
// results (backend reverseAllowed); No / unanswered keeps it out of them. Any charge for it comes from the rate card's terms.
const ReversePickupToggle: React.FC<Props> = ({ value, onChange }) => {
  const choice = (on: boolean, label: string) => (
    <button
      type="button"
      aria-pressed={value === on}
      onClick={() => onChange(on)}
      className={`px-4 py-1.5 text-sm font-semibold transition-colors ${
        value === on ? 'bg-blue-600 text-white' : 'bg-white dark:bg-[#0d2438] text-slate-600 dark:text-white hover:bg-slate-50'
      }`}
    >
      {label}
    </button>
  );
  return (
    <div className="mt-4 rounded-xl border border-slate-200 dark:border-[#1d3f5c] p-3 sm:p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
          <RotateCcw size={16} className="text-blue-600 shrink-0" /> Do you do reverse pickup?
          <span className="font-normal text-slate-500 dark:text-[#8fb0cf]">(collecting returns from the shipper's customer)</span>
        </p>
        <div className="inline-flex overflow-hidden rounded-lg border border-slate-300 dark:border-[#1d3f5c] divide-x divide-slate-300 dark:divide-[#1d3f5c]">
          {choice(true, 'Yes')}
          {choice(false, 'No')}
        </div>
      </div>
      <p className="mt-1.5 text-xs text-slate-500 dark:text-[#8fb0cf]">
        {value
          ? "Shippers who need a reverse pickup will see you, at these same rates. Any extra charge comes from your rate card's terms."
          : 'Shippers looking for a reverse pickup will not see you.'}
      </p>
    </div>
  );
};

export default ReversePickupToggle;
