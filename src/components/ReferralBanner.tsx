import React, { useEffect, useRef, useState } from 'react';
import axios from 'axios';
import { CheckCircle2, ClipboardList, Mail, X } from 'lucide-react';
import { API_BASE_URL } from '../config/apiConfig';
import { captureReferralFromUrl, clearStoredReferral } from '../utils/referral';

// Short, static "keep ready" list. Sign-up needs very little; the heavier items (KYC, rates) come
// after sign-up, so they are listed separately and marked as "later".
const NOW_ITEMS = [
  { label: 'GST number', hint: 'Your company name and address are fetched from it.' },
  { label: 'Mobile and WhatsApp number', hint: 'You verify the mobile with an OTP.' },
  { label: 'E-mail and a password', hint: 'Or sign up with Google.' },
];
const LATER_ITEMS = [
  'Aadhaar or PAN, and a live selfie (KYC)',
  '3 photos of your office or warehouse',
  'Your rate contract (PDF, Excel or photo): we read the charges from it',
];

const ReferralBanner: React.FC = () => {
  const [inviter, setInviter] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const startRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const code = captureReferralFromUrl();
    if (!code) return;
    axios.get(`${API_BASE_URL}/api/vendor-referral/public/${code}`)
      .then((r) => {
        // The bar below is the invitation; the checklist opens only when asked ("What to keep ready"), never over the form.
        if (r.data?.valid) setInviter(r.data.inviterName);
        else clearStoredReferral();
      })
      .catch(() => { /* keep the code; the server re-validates at submit */ });
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    document.addEventListener('keydown', onKey);
    startRef.current?.focus();
    return () => { document.body.style.overflow = prevOverflow; document.removeEventListener('keydown', onKey); };
  }, [open]);

  if (!inviter) return null;

  // An aggregator (?type=aggregator) enters no rates: each courier line brings its own.
  const isAggregator = new URLSearchParams(window.location.search).get('type') === 'aggregator';
  const laterItems = isAggregator
    ? LATER_ITEMS.filter((i) => !/rate contract/i.test(i))
    : LATER_ITEMS.map((i) => (/rate contract/i.test(i) ? i.replace('rate contract', `rate contract with ${inviter}`) : i));

  return (
    <>
      <div className="mx-auto mb-2 mt-1 flex max-w-[880px] flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50/70 px-4 py-2 text-sm text-slate-700">
        <span><b className="text-slate-900">{inviter}</b> is waiting to work with you on FreightCompare.</span>
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300 bg-white px-3 py-1.5 text-xs font-bold text-amber-700 hover:bg-amber-50"
        >
          <ClipboardList size={14} /> What to keep ready
        </button>
      </div>

      {open && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3 sm:p-6"
          onMouseDown={(e) => { if (e.target === e.currentTarget) setOpen(false); }}
        >
          <div role="dialog" aria-modal="true" aria-labelledby="referral-checklist-title" className="flex max-h-[96vh] w-full max-w-md flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">
            <div className="relative flex-none border-b border-amber-100 bg-amber-50 px-5 py-4">
              <button type="button" onClick={() => setOpen(false)} aria-label="Close" className="absolute right-3 top-3 rounded-lg p-1.5 text-slate-400 hover:bg-amber-100 hover:text-slate-700">
                <X size={18} />
              </button>
              <div className="flex items-center gap-3 pr-8">
                <span aria-hidden="true" className="flex h-11 w-11 flex-none items-center justify-center rounded-xl bg-amber-500 text-xl font-black text-white">
                  {inviter.trim().charAt(0).toUpperCase()}
                </span>
                <div className="min-w-0">
                  <p className="flex items-center gap-1 text-[11px] font-bold uppercase tracking-wide text-amber-700"><Mail size={12} /> Personal invitation</p>
                  <h2 id="referral-checklist-title" className="text-base font-extrabold leading-snug text-slate-900">
                    {inviter} wants you as their {isAggregator ? 'aggregator' : 'transporter'}
                  </h2>
                </div>
              </div>
              <p className="mt-2 text-xs text-slate-600">Finish sign-up and you appear in their vendor list right away. Sign-up takes about 2 minutes.</p>
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
              <h3 className="text-xs font-extrabold uppercase tracking-wide text-slate-500">For sign-up (now)</h3>
              <ul className="mt-2 space-y-2.5">
                {NOW_ITEMS.map((i) => (
                  <li key={i.label} className="flex items-start gap-2.5">
                    <CheckCircle2 size={18} className="mt-0.5 flex-none text-amber-500" />
                    <span className="min-w-0">
                      <span className="block text-sm font-semibold text-slate-800">{i.label}</span>
                      <span className="block text-xs text-slate-500">{i.hint}</span>
                    </span>
                  </li>
                ))}
              </ul>

              <h3 className="mt-5 text-xs font-extrabold uppercase tracking-wide text-slate-500">After sign-up (later)</h3>
              <ul className="mt-2 space-y-1.5 text-sm text-slate-600">
                {laterItems.map((i) => (
                  <li key={i} className="flex items-start gap-2.5"><span aria-hidden="true" className="mt-2 h-1.5 w-1.5 flex-none rounded-full bg-slate-300" />{i}</li>
                ))}
              </ul>
            </div>

            <div className="flex-none border-t border-slate-100 px-5 py-3">
              <button
                ref={startRef}
                type="button"
                onClick={() => setOpen(false)}
                className="w-full rounded-lg bg-amber-500 px-5 py-2.5 text-sm font-bold text-white hover:bg-amber-600"
              >
                Got it, start sign-up
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};

export default ReferralBanner;
