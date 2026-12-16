// "Things to check" as a pop-up table of decisions: one row per point the document reader could not settle, with the
// figures found in the document and answer buttons. Picking an answer applies it and closes that point; when none are left the pop-up closes itself.
import React from 'react';
import { createPortal } from 'react-dom';
import { Check, X } from 'lucide-react';
import { useModalIframePin } from '../hooks/useModalIframePin';
import { plainReview, type ReviewItem } from '../lib/contractExtras';

export interface ReviewActions {
  rovBasis?: 'invoice' | 'freight';
  minWeight: number;
  setRovBasis: (b: 'invoice' | 'freight') => void;
  setMinWeight: (kg: number) => void;
  openZones: () => void;
  openTable: () => void;
}

type Option = { label: string; hint?: string; selected?: boolean; run: () => void };
type Card = { question: string; options: Option[] };

const kgChoices = (quote: string) => Array.from(new Set(Array.from(quote.matchAll(/(\d+(?:\.\d+)?)\s*kg/gi)).map((m) => Number(m[1])))).filter((n) => n > 0).sort((a, b) => a - b);

// What we ask for each kind of point, and what each answer does.
function cardFor(r: ReviewItem, a: ReviewActions, resolve: () => void): Card {
  const f = r.field;
  if (/rov|fov/i.test(f)) {
    return {
      question: 'Your ROV / FOV percentage is taken on:',
      options: [
        { label: 'Invoice value', selected: (a.rovBasis ?? 'invoice') === 'invoice', run: () => { a.setRovBasis('invoice'); resolve(); } },
        { label: 'Freight amount', selected: a.rovBasis === 'freight', run: () => { a.setRovBasis('freight'); resolve(); } },
      ],
    };
  }
  if (/gst/i.test(f)) {
    return {
      question: 'Is GST added on top of your rates?',
      options: [
        { label: 'Yes, add it on top', hint: 'Keeps the GST % in the table', run: resolve },
        { label: 'Let me edit GST %', run: () => { resolve(); a.openTable(); } },
      ],
    };
  }
  if (/min.?weight/i.test(f)) {
    const kgs = kgChoices(r.quote);
    return {
      question: 'Minimum chargeable weight for road:',
      options: (kgs.length ? kgs : [a.minWeight]).map((kg) => ({ label: `${kg} kg`, selected: a.minWeight === kg, run: () => { a.setMinWeight(kg); resolve(); } })),
    };
  }
  if (/service area|unzoned/i.test(f)) {
    return {
      question: 'Do you deliver to these pincodes?',
      options: [
        { label: 'No, leave them out', run: resolve },
        { label: 'Yes, add them to a zone', run: () => { resolve(); a.openZones(); } },
      ],
    };
  }
  return { question: 'Have you checked this?', options: [{ label: 'Yes, I will check it in the table', run: resolve }] };
}

// The figures in the document's own words, so the table reads price-first: "₹75", "0.2%", "100 kg".
const clean = (n: string) => n.replace(/,/g, '');
export function valueChips(quote: string): string[] {
  const out: string[] = [];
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
            <p className="mt-0.5 text-xs text-slate-500">We read these from your document. Pick an answer on each row; you can still change it in the table.</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="shrink-0 rounded-full p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"><X size={16} /></button>
        </div>

        <div className="flex-1 overflow-y-auto">
          <div className="sticky top-0 z-10 hidden grid-cols-[130px_minmax(0,1fr)_minmax(0,1.25fr)] gap-4 border-b border-slate-200 bg-slate-50 px-5 py-2 text-[11px] font-semibold text-slate-500 dark:border-[#1d3f5c] dark:bg-[#0a1b2b] sm:grid">
            <span>Charge</span><span>Your document says</span><span>Your choice</span>
          </div>
          <ul className="divide-y divide-slate-100 dark:divide-[#1d3f5c]">
            {items.map((r) => {
              const v = plainReview(r);
              const card = cardFor(r, actions, () => onResolve(r));
              const chips = valueChips(r.quote).filter((c) => !card.options.some((o) => o.label === c)); // figures already on a button are not shown twice
              return (
                <li key={`${r.field}|${r.quote}`} className="grid gap-x-4 gap-y-2 px-5 py-3.5 sm:grid-cols-[130px_minmax(0,1fr)_minmax(0,1.25fr)] sm:items-center">
                  <p className="text-sm font-bold text-slate-900 dark:text-white">{v.title}</p>
                  <div className="min-w-0">
                    {chips.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {chips.map((c) => <span key={c} className="rounded-md bg-slate-100 px-2 py-0.5 text-sm font-bold tabular-nums text-slate-900 dark:bg-white/10 dark:text-white">{c}</span>)}
                      </div>
                    )}
                    {v.quote ? <p title={v.quote} className={`${chips.length ? 'mt-1' : ''} line-clamp-2 text-xs italic text-slate-500`}>“{v.quote}”</p> : null}
                  </div>
                  <div>
                    <p className="mb-1 text-xs text-slate-500">{card.question}</p>
                    <div className="flex flex-wrap gap-1.5">
                      {card.options.map((o) => (
                        <button key={o.label} type="button" onClick={o.run} title={o.hint}
                          className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors ${o.selected ? 'border-blue-600 bg-blue-50 text-blue-700' : 'border-slate-300 bg-white text-slate-700 hover:border-blue-400 hover:bg-blue-50'}`}>
                          {o.selected && <Check size={13} />}{o.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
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
