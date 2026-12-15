import React from 'react';
import { Clock } from 'lucide-react';

// "Book by" time for a same-day pickup. After it, shippers booking you are asked to pick tomorrow or later.
const PickupCutoffField: React.FC<{ value: string | undefined; onChange: (v: string) => void }> = ({ value, onChange }) => (
  <div className="mb-4 rounded-xl border-2 border-slate-200 dark:border-[#1d3f5c] p-4">
    <label className="flex flex-wrap items-center gap-3 text-sm font-bold text-slate-900 dark:text-white">
      <Clock size={16} className="text-blue-600 shrink-0" /> Book by this time for a same-day pickup
      <input type="time" value={value || ''} onChange={(e) => onChange(e.target.value)} className="rounded-lg border border-slate-300 dark:border-[#1d3f5c] bg-white dark:bg-[#0d2438] px-3 py-1.5 text-sm font-medium" />
    </label>
    <p className="mt-2 text-xs text-slate-500 dark:text-[#8fb0cf]">Leave it empty if you can pick up the same day at any time.</p>
  </div>
);

export default PickupCutoffField;
