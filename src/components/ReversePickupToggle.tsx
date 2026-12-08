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
      className={`flex-1 rounded-lg border-2 px-4 py-2 text-sm font-bold transition-colors ${
        value === on
          ? 'border-blue-600 bg-blue-600 text-white'
          : 'border-slate-300 dark:border-[#1d3f5c] bg-white dark:bg-[#0d2438] text-slate-700 dark:text-white hover:border-blue-400'
      }`}
    >
      {label}
    </button>
  );
  return (
    <div className="mb-4 rounded-xl border-2 border-blue-200 dark:border-blue-900 bg-blue-50 dark:bg-blue-950/30 p-4">
      <p className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
        <RotateCcw size={16} className="text-blue-600 shrink-0" /> Do you do reverse pickup?
      </p>
      <p className="mt-1 text-sm text-slate-600 dark:text-[#8fb0cf]">
        Reverse pickup means you collect goods from the shipper's customer and bring them back to the shipper, for example returns.
      </p>
      <div className="mt-3 flex gap-2 sm:max-w-xs">
        {choice(true, 'Yes')}
        {choice(false, 'No')}
      </div>
      <p className="mt-2 text-xs text-slate-500 dark:text-[#8fb0cf]">
        {value
          ? "Shippers who need a reverse pickup will see you in their results, at these same rates. Any extra charge for it is shown from your rate card's terms."
          : 'Shippers looking for a reverse pickup will not see you.'}
      </p>
    </div>
  );
};

export default ReversePickupToggle;
