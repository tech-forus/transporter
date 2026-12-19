import React, { useEffect, useState } from 'react';

// 12-hour time entry with a fixed, greyed AM (opening) or PM (closing) label; that stores 24-hour "HH:mm" (what the backend and calculators read).
// Typing "4" or "4:30" means the field's default period (AM for opening, PM for closing); "16" or "16:30" means 4 PM;
// 12 is noon. 
export const parseTime = (text: string, pm: boolean): string | null => {
  const d = text.replace(/[^\d:]/g, '');
  const m = d.includes(':') ? d.match(/^(\d{1,2}):(\d{1,2})$/) : d.match(/^(\d{1,2})(\d{2})?$/);
  if (!m) return null;
  const h = Number(m[1]), min = Number(m[2] ?? 0);
  if (h > 23 || min > 59) return null;
  const h24 = h >= 13 || h === 0 ? h : h === 12 ? 12 : h + (pm ? 12 : 0);
  return `${String(h24).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
};
const show = (v: string) => { const [h, m] = v.split(':').map(Number); return `${h % 12 || 12}:${String(m).padStart(2, '0')}`; };

const TimeField: React.FC<{ value: string | undefined; onChange: (v: string) => void; defaultPeriod: 'AM' | 'PM'; id?: string; label?: string }> = ({ value, onChange, defaultPeriod, id, label }) => {
  const [text, setText] = useState(value ? show(value) : '');
  const pm = defaultPeriod === 'PM'; // fixed: opening is AM, closing is PM (type 16 for 4 PM, it is read the same)
  useEffect(() => { setText(value ? show(value) : ''); }, [value]);

  const commit = () => {
    if (!text.trim()) { onChange(''); return; }
    const v = parseTime(text, pm);
    if (v) onChange(v); else setText(value ? show(value) : '');
  };
  return (
    <div className="inline-flex items-center gap-1.5">
      <input id={id} aria-label={label} inputMode="numeric" placeholder="--:--" value={text} onChange={(e) => setText(e.target.value)} onBlur={commit}
        onKeyDown={(e) => { if (e.key === 'Enter') commit(); }}
        className="w-20 rounded-lg border border-slate-300 bg-white px-3 py-1 text-center text-sm font-medium dark:border-[#1d3f5c] dark:bg-[#0d2438]" />
      <span aria-hidden className="text-xs font-semibold text-slate-400 dark:text-[#8fb0cf]">{defaultPeriod}</span>
    </div>
  );
};

export default TimeField;
