// "Things to check" as a pop-up table of decisions: one row per point the document reader could not settle, with the
// figures found in the document and answer buttons. Picking an answer applies it and closes that point; when none are left the pop-up closes itself.
import React from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { useModalIframePin } from '../hooks/useModalIframePin';
import { plainReview, type ReviewItem } from '../lib/contractExtras';

export interface ReviewActions {
  rovBasis?: 'invoice' | 'freight';
  minWeight: number;
  setRovBasis: (b: 'invoice' | 'freight') => void;
  setMinWeight: (kg: number) => void;
  openTable: () => void;
}

type Option = { label: string; hint?: string; run: () => void };
type Card = { title?: string; found?: string; question: string; options: Option[] };

const kgChoices = (quote: string) => Array.from(new Set(Array.from(quote.matchAll(/(\d+(?:\.\d+)?)\s*kg/gi)).map((m) => Number(m[1])))).filter((n) => n > 0).sort((a, b) => a - b);

// What we ask for each kind of point, and what each answer does.
function cardFor(r: ReviewItem, a: ReviewActions, resolve: () => void): Card {
  const f = r.field;
  if (/rov|fov/i.test(f)) {
    return {
      question: 'Your ROV / FOV percentage is taken on:',
      options: [
        { label: 'Invoice value', run: () => { a.setRovBasis('invoice'); resolve(); } },
        { label: 'Freight amount', run: () => { a.setRovBasis('freight'); resolve(); } },
      ],
    };
  }
  if (/min.?weight/i.test(f)) {
    const kgs = kgChoices(r.quote);
    return {
      found: kgs.length > 1 ? `${kgs.length} different weights` : undefined,
      question: 'Which is your minimum weight by road?',
      options: (kgs.length ? kgs : [a.minWeight]).map((kg) => ({ label: `${kg} kg`, run: () => { a.setMinWeight(kg); resolve(); } })),
    };
  }
  const confirm = [{ label: 'Yes, correct', run: resolve }, { label: 'No, I will edit it', run: () => { resolve(); a.openTable(); } }];
  // The reader reports the date printed on the quote; no end date is saved or applied, so there is nothing to confirm.
  if (/valid/i.test(f)) return { title: 'Quote date', question: 'This is the date on your quote. It does not end your rates.', options: [{ label: 'OK', run: resolve }] };
  if (/divisor|cft/i.test(f)) return { title: 'Volumetric weight', question: 'Is this how you calculate it?', options: confirm };
  return { question: 'Is the amount in your document right?', options: confirm };
}

// The figures in the document's own words, so the table reads price-first: "₹75", "0.2%", "100 kg".
const clean = (n: string) => n.replace(/,/g, '');
export function valueChips(quote: string): string[] {
  const out: string[] = [];
  const cft = quote.match(/1\s*cft\s*=\s*(\d+(?:\.\d+)?)\s*kg/i);
  if (cft) return [`1 CFT = ${cft[1]} kg`];
  for (const m of quote.matchAll(/\b\d{1,2}[/-]\d{1,2}[/-]\d{4}\b/g)) out.push(m[0]);
  for (const m of quote.matchAll(/(?:₹|rs\.?|inr)\s*(\d[\d,]*(?:\.\d+)?)|(\d[\d,]*(?:\.\d+)?)\s*\/-/gi)) out.push(`₹${Number(clean(m[1] || m[2])).toLocaleString('en-IN')}`);
  for (const m of quote.matchAll(/(\d+(?:\.\d+)?)\s*%/g)) out.push(`${m[1]}%`);
  for (const m of quote.matchAll(/(\d+(?:\.\d+)?)\s*kg/gi)) out.push(`${m[1]} kg`);
  for (const m of quote.matchAll(/(\d[\d,]*)\s*pincodes?/gi)) out.push(`${Number(clean(m[1])).toLocaleString('en-IN')} pincodes`);
  return Array.from(new Set(out)).slice(0, 4);
}

const ReviewDecisionsModal: React.FC<{ items: ReviewItem[]; actions: ReviewActions; onResolve: (item: ReviewItem) => void; onClose: () => void }> = ({ items, actions, onResolve, onClose }) => {
  const pin = useModalIframePin(true);
  return createPortal(
    <div className="fixed inset-0 z-[200] flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-sm" style={pin} onClick={onClose}>
      <div role="dialog" aria-label="Quick check" onClick={(e) => e.stopPropagation()} onKeyDown={(e) => { if (e.key === 'Escape') onClose(); }}
        className="flex max-h-full w-full max-w-[780px] flex-col overflow-hidden rounded-2xl bg-white shadow-2xl dark:bg-[#0d2438]">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5 dark:border-[#1d3f5c]">
          <div>
            <h3 className="text-base font-bold text-slate-900 dark:text-white">{items.length === 1 ? 'One quick check' : `${items.length} quick checks`}</h3>
            <p className="mt-0.5 text-xs text-slate-500">We read these from your document. Answer each row. You can change any of it later.</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="shrink-0 rounded-full p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"><X size={16} /></button>
        </div>

        <div className="flex-1 overflow-auto px-5 py-4">
          <table className="w-full min-w-[640px] border-collapse">
            <thead>
              <tr>
                {['Item', 'In your document', 'Please confirm'].map((h) => <th key={h} scope="col" className="border border-slate-200 bg-slate-50 px-3 py-2 text-left text-[11px] font-semibold text-slate-500 dark:border-[#1d3f5c] dark:bg-[#0a1b2b]">{h}</th>)}
              </tr>
            </thead>
            <tbody>
              {items.map((r) => {
                const v = plainReview(r);
                const card = cardFor(r, actions, () => onResolve(r));
                const chips = card.found ? [] : valueChips(r.quote);
                return (
                  <tr key={`${r.field}|${r.quote}`}>
                    <th scope="row" className="w-[150px] border border-slate-200 px-3 py-3 align-middle dark:border-[#1d3f5c] text-left text-sm font-bold text-slate-900 dark:text-white">{card.title ?? v.title}</th>
                    <td className="w-[250px] border border-slate-200 px-3 py-3 align-middle dark:border-[#1d3f5c]">
                      {card.found && <p className="text-sm font-bold text-slate-900 dark:text-white">{card.found}</p>}
                      {chips.length > 0 && <p className="text-sm font-bold tabular-nums text-slate-900 dark:text-white">{chips.join('  •  ')}</p>}
                      {v.quote ? <p title={v.quote} className="mt-1 line-clamp-2 text-xs italic text-slate-500">“{v.quote}”</p> : null}
                    </td>
                    <td className="border border-slate-200 px-3 py-3 align-middle dark:border-[#1d3f5c]">
                      <p className="mb-1.5 text-xs font-medium text-slate-700 dark:text-slate-300">{card.question}</p>
                      <div className="flex flex-wrap gap-1.5">
                        {card.options.map((o) => (
                          <button key={o.label} type="button" onClick={o.run} title={o.hint}
                            className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors border-slate-300 bg-white text-slate-700 hover:border-blue-400 hover:bg-blue-50`}>
                            {o.label}
                          </button>
                        ))}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <div className="flex items-center justify-end border-t border-slate-200 bg-slate-50 px-4 py-3 dark:border-[#1d3f5c] dark:bg-white/5">
          <button type="button" onClick={onClose} className="rounded-lg px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-200/60">Decide later</button>
        </div>
      </div>
    </div>,
    document.body,
  );
};

export default ReviewDecisionsModal;
