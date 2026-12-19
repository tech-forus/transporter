// Side panel listing the rate-setup steps and how far along the transporter is —
// same idea as the shipper Add Vendor "Progress" panel. Any step with an onClick
// can be opened at any time; saving is still gated by the page itself.
import React from 'react';
import { Check } from 'lucide-react';

export type SetupStepStatus = 'done' | 'current' | 'todo';

export interface SetupStep {
  key: string;
  label: string;
  status: SetupStepStatus;
  /** Short status line under the label, e.g. "From your file". Defaults by status. */
  hint?: string;
  onClick?: () => void;
}

const DEFAULT_HINT: Record<SetupStepStatus, string> = {
  done: 'Completed',
  current: 'In progress',
  todo: 'Not started',
};

const SetupProgressPanel: React.FC<{ steps: SetupStep[]; className?: string }> = ({ steps, className = '' }) => {
  const done = steps.filter((s) => s.status === 'done').length;

  return (
    <aside className={`rounded-2xl border border-slate-200 dark:border-[#1d3f5c] bg-white dark:bg-[#0d2438] shadow-sm ${className}`}>
      <div className="border-b border-slate-100 dark:border-[#1d3f5c] px-3 py-3">
        <p className="text-base font-black text-slate-900 dark:text-white">Your setup</p>
        <p className="text-xs text-slate-500 dark:text-[#8fb0cf]">{done} of {steps.length} steps done</p>
      </div>

      <ol className="p-2">
        {steps.map((s, i) => {
          const clickable = !!s.onClick;
          const body = (
            <>
              <span
                className={`flex h-7 w-7 flex-none items-center justify-center rounded-full text-xs font-black transition-colors
                  ${s.status === 'done' ? 'bg-[var(--a600,#7c3aed)] text-white'
                    : s.status === 'current' ? 'border-2 border-blue-600 text-blue-700 dark:text-blue-400'
                    : 'bg-slate-100 dark:bg-[#08141f] text-slate-400 dark:text-[#6f93b8]'}`}
              >
                {s.status === 'done' ? <Check size={14} /> : i + 1}
              </span>
              <span className="min-w-0 text-left">
                <span className={`block text-sm font-bold ${s.status === 'todo' ? 'text-slate-500 dark:text-[#8fb0cf]' : 'text-slate-900 dark:text-white'}`}>{s.label}</span>
                <span className={`block text-xs ${s.status === 'done' ? 'text-[var(--a600,#7c3aed)] dark:text-violet-300' : s.status === 'current' ? 'text-blue-600 dark:text-blue-400' : 'text-slate-400 dark:text-[#6f93b8]'}`}>
                  {s.hint ?? (clickable && s.status === 'todo' ? 'Click to open' : DEFAULT_HINT[s.status])}
                </span>
              </span>
            </>
          );
          return (
            <li key={s.key}>
              {clickable ? (
                <button type="button" onClick={s.onClick} className="flex w-full items-center gap-2.5 rounded-xl px-2 py-1.5 hover:bg-slate-50 dark:hover:bg-white/5 transition-colors">
                  {body}
                </button>
              ) : (
                <div className="flex items-center gap-2.5 px-2 py-1.5">{body}</div>
              )}
            </li>
          );
        })}
      </ol>
    </aside>
  );
};

export default SetupProgressPanel;
