// "Things to check" as a pop-up of decisions: each point the document reader could not settle is one question with
// answer buttons. Picking an answer applies it and closes that point; when none are left the pop-up closes itself.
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

const ReviewDecisionsModal: React.FC<{ items: ReviewItem[]; actions: ReviewActions; onResolve: (item: ReviewItem) => void; onClose: () => void }> = ({ items, actions, onResolve, onClose }) => {
  const pin = useModalIframePin(true);
  return createPortal(
    <div className="fixed inset-0 z-[200] flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-sm" style={pin} onClick={onClose}>
      <div role="dialog" aria-label="Quick check" onClick={(e) => e.stopPropagation()} onKeyDown={(e) => { if (e.key === 'Escape') onClose(); }}
        className="flex max-h-full w-full max-w-[520px] flex-col overflow-hidden rounded-2xl bg-white shadow-2xl dark:bg-[#0d2438]">
        <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-5 py-3.5 dark:border-[#1d3f5c] dark:bg-white/5">
          <div>
            <h3 className="text-sm font-bold text-slate-800 dark:text-white">{items.length === 1 ? 'One quick check' : `${items.length} quick checks`}</h3>
            <p className="mt-0.5 text-[11px] text-slate-500">Pick an answer for each. You can still change it in the table.</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="shrink-0 rounded-full p-1.5 text-slate-400 hover:bg-slate-200/50 hover:text-slate-600"><X size={16} /></button>
        </div>
        <div className="flex-1 space-y-2.5 overflow-y-auto p-3">
          {items.map((r) => {
            const v = plainReview(r);
            const card = cardFor(r, actions, () => onResolve(r));
            return (
              <div key={`${r.field}|${r.quote}`} className="rounded-xl border border-slate-200 p-3 dark:border-[#1d3f5c]">
                <p className="text-sm font-bold text-slate-800 dark:text-white">{v.title}</p>
                {v.quote ? <p className="mt-0.5 text-[12px] italic text-slate-500">Your document says: “{v.quote}”</p> : null}
                <p className="mt-2 text-[13px] font-medium text-slate-700 dark:text-slate-200">{card.question}</p>
                <div className="mt-1.5 flex flex-wrap gap-2">
                  {card.options.map((o) => (
                    <button key={o.label} type="button" onClick={o.run} title={o.hint}
                      className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors ${o.selected ? 'border-blue-600 bg-blue-50 text-blue-700' : 'border-slate-300 bg-white text-slate-700 hover:border-blue-400 hover:bg-blue-50'}`}>
                      {o.selected && <Check size={13} />}{o.label}
                    </button>
                  ))}
                </div>
              </div>
            );
          })}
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
