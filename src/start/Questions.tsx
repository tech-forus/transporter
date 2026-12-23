// All questions of a round on one page, our best answer already picked where we have one: most carriers read down and tap once.
import React, { useState } from 'react';
import { IS_VIEWPORT_FRAME } from '../config/host';
import type { Answer, JobQuestion } from './job';

export const card = 'rounded-2xl border border-slate-200 bg-white p-4 dark:border-[#1d3f5c] dark:bg-[#0f2437]';
export const primary = 'w-full min-h-[48px] rounded-xl bg-amber-400 px-4 text-[15px] font-bold text-slate-900 dark:text-stone-900 disabled:opacity-50';
export const field = 'min-h-[44px] w-full min-w-0 rounded-xl border border-slate-300 bg-white px-3 text-[15px] text-slate-900 outline-none focus:border-amber-500 dark:border-[#2a5273] dark:bg-[#0b1b2b] dark:text-white';
// The one button that matters stays on screen. Older app versions grow this frame to the page's height: there it simply comes last.
export const bottomBar = `border-slate-200 bg-white p-3 dark:border-[#1d3f5c] dark:bg-[#0b1b2b] ${IS_VIEWPORT_FRAME ? 'fixed inset-x-0 bottom-0 z-20 border-t' : 'rounded-2xl border'}`;
export const muted = 'text-[13px] leading-snug text-slate-600 dark:text-[#a9c4de]';

export const isAnswered = (q: JobQuestion, a?: Answer) =>
  q.kind === 'grid' ? true : q.kind === 'numbers' ? !!a && typeof a === 'object' && Object.values(a).some((v) => Number(v) > 0) : typeof a === 'number' || (typeof a === 'string' && !!a.trim());

export const startAnswers = (qs: JobQuestion[]): Record<string, Answer> => Object.fromEntries(qs.flatMap((q): [string, Answer][] =>
  q.kind === 'grid' ? [[q.id, Object.fromEntries((q.rows || []).map((r) => [r.key, r.suggest || '']))]] : q.kind === 'numbers' ? [[q.id, {}]] : typeof q.suggested === 'number' ? [[q.id, q.suggested]] : []));

const Choice: React.FC<{ q: JobQuestion; value?: Answer; onChange: (a: Answer) => void }> = ({ q, value, onChange }) => {
  const [writing, setWriting] = useState(typeof value === 'string' || !q.options.length);
  const short = q.options.every((o) => String(o).length <= 16);
  const chip = (on: boolean) => `min-h-[44px] rounded-xl border px-3.5 py-2 text-left text-sm font-semibold ${on ? 'border-amber-400 bg-amber-400 text-slate-900 dark:text-stone-900' : 'border-slate-300 text-slate-800 dark:border-[#2a5273] dark:text-slate-100'}`;
  return (
    <div className="mt-3 space-y-2">
      {q.options.length > 0 && (
        <div className={short ? 'flex flex-wrap gap-2' : 'grid gap-2'} role="radiogroup" aria-label={q.title}>
          {q.options.map((o, i) => <button key={String(o)} type="button" role="radio" aria-checked={value === i} className={chip(value === i)} onClick={() => { setWriting(false); onChange(i); }}>{o}</button>)}
          {q.typed && !writing && <button type="button" className={`${chip(false)} border-dashed`} onClick={() => { setWriting(true); onChange(''); }}>Something else</button>}
        </div>
      )}
      {q.typed && writing && <input autoFocus={q.options.length > 0} className={field} aria-label={q.title} placeholder="Type your answer" value={typeof value === 'string' ? value : ''} onChange={(e) => onChange(e.target.value)} />}
    </div>
  );
};

/** What only they can answer comes first; the long list we already filled in comes last. */
export const inOrder = (qs: JobQuestion[]) => { const picked = startAnswers(qs), rank = (q: JobQuestion) => (q.kind === 'grid' ? 2 : isAnswered(q, picked[q.id]) ? 1 : 0); return [...qs].sort((a, b) => rank(a) - rank(b)); };

const Questions: React.FC<{ questions: JobQuestion[]; busy: boolean; onSend: (a: Record<string, Answer>) => void; onAddFile: () => void }> = ({ questions: asked, busy, onSend, onAddFile }) => {
  const [questions] = useState(() => inOrder(asked));
  const [answers, setAnswers] = useState(() => startAnswers(questions));
  const [anyPicked] = useState(() => questions.some((q) => q.kind !== 'numbers' && isAnswered(q, startAnswers(questions)[q.id])));
  const [missed, setMissed] = useState(false);
  const set = (id: string, a: Answer) => setAnswers((s) => ({ ...s, [id]: a }));
  const inRow = (id: string, key: string, v: string) => setAnswers((s) => ({ ...s, [id]: { ...(s[id] as Record<string, string>), [key]: v } }));
  const open = questions.filter((q) => !isAnswered(q, answers[q.id]));
  const send = () => {
    if (open.length) { setMissed(true); document.getElementById(`q-${questions.indexOf(open[0])}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' }); return; }
    onSend(answers);
  };
  return (
    <div className="space-y-3">
      <div>
        <h1 className="text-xl font-extrabold text-slate-900 dark:text-white">Please clear up {questions.length === 1 ? 'one thing' : `${questions.length} things`}</h1>
        {anyPicked && <p className={`${muted} mt-0.5`}>We picked an answer where we could. Change it if it is wrong.</p>}
      </div>
      {questions.map((q, i) => (
        <section key={q.id} id={`q-${i}`} className={`${card} ${missed && open.includes(q) ? '!border-rose-500' : ''}`}>
          <h2 className="text-[15px] font-bold leading-snug text-slate-900 dark:text-white">{q.title}</h2>
          {q.help && <p className={`${muted} mt-1`}>{q.help}</p>}
          {q.error && <p className="mt-1 text-[13px] font-semibold text-rose-600 dark:text-rose-400">{q.error}</p>}
          {q.kind === 'grid' && (
            <ul className="mt-2 divide-y divide-slate-100 dark:divide-white/10">
              {(q.rows || []).map((r) => (
                <li key={r.key} className="flex items-center justify-between gap-3 py-2">
                  <span className="min-w-0 text-sm font-semibold text-slate-800 dark:text-slate-100">{r.label}</span>
                  <select aria-label={r.label} className={`${field} !w-[52%] shrink-0 !px-2 !text-sm`} value={(answers[q.id] as Record<string, string>)[r.key] ?? ''} onChange={(e) => inRow(q.id, r.key, e.target.value)}>
                    {q.options.map((o: any) => <option key={o.value} value={o.value}>{o.label}</option>)}
                  </select>
                </li>
              ))}
            </ul>
          )}
          {q.kind === 'numbers' && (
            <ul className="mt-3 space-y-2.5">
              {(q.rows || []).map((r) => (
                <li key={r.key} className="flex items-center gap-3">
                  <label htmlFor={`n-${i}-${r.key}`} className="min-w-0 flex-1 text-sm font-medium leading-snug text-slate-800 dark:text-slate-100">{r.label}</label>
                  <input id={`n-${i}-${r.key}`} inputMode="decimal" className={`${field} !w-28 shrink-0`} placeholder={q.unit} value={(answers[q.id] as Record<string, string>)[r.key] ?? ''} onChange={(e) => inRow(q.id, r.key, e.target.value.replace(/[^\d.]/g, ''))} />
                </li>
              ))}
            </ul>
          )}
          {!q.kind && <Choice q={q} value={answers[q.id]} onChange={(a) => set(q.id, a)} />}
          {missed && open.includes(q) && <p className="mt-2 text-[13px] font-semibold text-rose-600 dark:text-rose-400">Please answer this one.</p>}
        </section>
      ))}
      <button type="button" className={primary} disabled={busy} onClick={send}>{busy ? 'Sending' : 'Done'}</button>
      <button type="button" className={`${muted} block w-full py-2 text-center underline`} disabled={busy} onClick={onAddFile}>Add another file instead</button>
    </div>
  );
};
export default Questions;
