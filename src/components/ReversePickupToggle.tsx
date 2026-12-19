import React from 'react';

interface Props {
  value: boolean | undefined;
  onChange: (v: boolean) => void;
  /** Set after a Save attempt with no answer. */
  error?: boolean;
  /** One-line form (no label column), for sitting beside another field. */
  inline?: boolean;
}

// Reverse pickup = collecting goods from the shipper's customer (returns). Yes puts the carrier in shippers' "reverse pickup"
// results (backend reverseAllowed); No / unanswered keeps it out of them. Any charge for it comes from the rate card's terms.
const ReversePickupToggle: React.FC<Props> = ({ value, onChange, error, inline }) => {
  const choice = (on: boolean, label: string) => (
    <button
      type="button"
      aria-pressed={value === on}
      onClick={() => onChange(on)}
      className={`px-4 py-1.5 text-sm font-semibold transition-colors ${
        value === on ? 'bg-slate-700 text-white dark:bg-white/20' : 'bg-white dark:bg-[#0d2438] text-slate-600 dark:text-white hover:bg-slate-50'
      }`}
    >
      {label}
    </button>
  );
  const unanswered = value === undefined;
  return (
    <div id="reversePickupQuestion" className={`${inline ? 'flex flex-wrap items-center gap-3 rounded-lg px-2 py-1' : 'grid items-center gap-x-3 gap-y-1 px-3 py-2 sm:grid-cols-[11rem_minmax(0,1fr)]'} ${unanswered ? (error ? 'bg-red-50 dark:bg-red-950/30' : 'bg-amber-50 dark:bg-amber-900/20') : ''}`}>
      <p className="text-sm font-semibold text-slate-700 dark:text-white">Reverse pickup <span className="text-red-600" aria-label="required">*</span></p>
      <div className="flex flex-wrap items-center gap-3">
        <div className="inline-flex overflow-hidden rounded-lg border border-slate-300 dark:border-[#1d3f5c] divide-x divide-slate-300 dark:divide-[#1d3f5c]">
          {choice(true, 'Yes')}
          {choice(false, 'No')}
        </div>
        {error && unanswered && <p role="alert" className="text-xs font-semibold text-red-600">Choose Yes or No to continue.</p>}
      </div>
    </div>
  );
};

export default ReversePickupToggle;
