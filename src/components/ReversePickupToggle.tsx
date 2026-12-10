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
      className={`rounded-md border px-3.5 py-1 text-xs font-bold transition-colors ${
        value === on
          ? 'border-blue-600 bg-blue-600 text-white'
          : 'border-slate-300 dark:border-[#1d3f5c] bg-white dark:bg-[#0d2438] text-slate-700 dark:text-white hover:border-blue-400'
      }`}
    >
      {label}
    </button>
  );
  return (
    <div className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-1.5 rounded-xl border border-slate-200 dark:border-[#1d3f5c] bg-slate-50 dark:bg-[#08141f]/50 px-4 py-2.5"
      title="Collecting goods from the shipper's customer and bringing them back to the shipper, for example returns. Yes puts you in shippers' reverse pickup results at these same rates.">
      <RotateCcw size={15} className="text-blue-600 shrink-0" />
      <span className="text-sm font-semibold text-slate-800 dark:text-white">Do you do reverse pickup?</span>
      <span className="text-xs text-slate-500 dark:text-[#8fb0cf]">Collecting returns from the customer</span>
      <div className="ml-auto flex gap-1.5">
        {choice(true, 'Yes')}
        {choice(false, 'No')}
      </div>
    </div>
  );
};

export default ReversePickupToggle;
