// The go-live choice, a popup over the dashboard map: which rates should every shipper see? An existing shipper contract,
// or a newly uploaded one. Every other contract stays private (the server switches those shippers to custom rates).
import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import axios from 'axios';
import toast from 'react-hot-toast';
import { ArrowRight, Lock, X } from 'lucide-react';
import { useModalIframePin } from '../hooks/useModalIframePin';
import { API_BASE_URL } from '../config/apiConfig';
import { requestGoPublic, PUBLIC_STATUS_REFRESH_EVENT } from './GoPublicCard';
import { useRateSetup } from '../hooks/useRateSetup';
import { Chill, PrivacyDiagram } from './GoLiveArt';

interface LinkRow { linkId: string; shipperName: string; rateMode: 'shared' | 'custom' }

const fetchLinks = async (): Promise<LinkRow[]> =>
  (await axios.get(`${API_BASE_URL}/api/vendor-referral/my-links`, { withCredentials: true })).data.data;

/** The distinct contracts on file: shippers on shared rates have the same one. 'main' is a card tied to no shipper. */
function contracts(links: LinkRow[]) {
  const shared = links.filter((l) => l.rateMode === 'shared');
  return [
    ...(shared.length
      ? [{ id: shared[0].linkId, label: shared.length === 1 ? shared[0].shipperName : `${shared.map((l) => l.shipperName).join(', ')} (same rates)` }]
      : [{ id: 'main', label: 'Your main rate card' }]),
    ...links.filter((l) => l.rateMode === 'custom').map((l) => ({ id: l.linkId, label: l.shipperName })),
  ];
}

// Before a public upload replaces the main rate card, shippers who share it are switched to their own copy, keeping today's price.
export async function keepLinkedRates() {
  for (const l of (await fetchLinks()).filter((x) => x.rateMode === 'shared')) {
    await axios.put(`${API_BASE_URL}/api/vendor-referral/links/${l.linkId}/mode`, { mode: 'custom' }, { withCredentials: true });
  }
}

interface Props {
  accountType: 'business' | 'individual';
  kycLocked: boolean;
  underReview: boolean;
  onNeedKyc: () => void;
  onClose: () => void;
  /** Already chosen (rates uploaded and saved): show only the celebration. */
  done?: 'public' | 'pending_public';
  /** It was public before this visit, so no congratulations. */
  already?: boolean;
  /** Preview only: an account with no rates yet. */
  noRates?: boolean;
}

const PANEL = 'flex flex-col rounded-2xl border border-slate-200 p-4 dark:border-white/10';
const HEADING = 'font-extrabold text-slate-900 dark:text-white';
const NOTE = 'text-xs text-slate-600 dark:text-slate-300';
const BUTTON = 'mt-auto inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-bold transition hover:opacity-90 active:scale-[0.98] disabled:opacity-40';

const GoLiveChoices: React.FC<Props> = ({ accountType, kycLocked, underReview, onNeedKyc, onClose, done, already, noRates }) => {
  const navigate = useNavigate();
  const rateSetup = useRateSetup();
  const { setupPath } = rateSetup;
  const needsSetup = noRates || rateSetup.needsSetup;
  // While KYC is being checked there is nothing to choose; the art below says the waiting is on us.
  const kycTodo = kycLocked && !underReview;
  const [links, setLinks] = useState<LinkRow[] | null>(null);
  const [picked, setPicked] = useState('');
  const [busy, setBusy] = useState(false);
  const [chosen, setChosen] = useState<'public' | 'pending_public'>();
  const result = done ?? chosen ?? (underReview ? 'checking' : undefined);
  const finish = () => { window.dispatchEvent(new Event(PUBLIC_STATUS_REFRESH_EVENT)); onClose(); };
  useEffect(() => { fetchLinks().then(setLinks).catch(() => toast.error('Could not load your contracts. Refresh and try again.')); }, []);
  // Inside the website iframe this pins the popup to the visible part of the screen.
  const pinStyle = useModalIframePin(true);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  // An owner-operator prices lanes, which have no per-shipper copy: there is only one set of rates to publish.
  const business = accountType === 'business';
  const options = business && links ? contracts(links) : [];
  // A card tied to no shipper (e.g. one just uploaded for the public) and a lone contract are preselected.
  const selected = picked || (options[0]?.id === 'main' || options.length === 1 ? options[0].id : '');
  // A shipper's own (custom) contract is shown in the rate editor; everything else is the main rate card.
  const viewPath = links?.some((l) => l.linkId === selected && l.rateMode === 'custom') ? `/profile/rates/edit?linkId=${selected}` : '/profile/rates/edit';

  const goLive = async () => {
        setBusy(true);
    try {
      const visibility = await requestGoPublic(business && selected !== 'main' ? selected : undefined);
      setChosen(visibility === 'pending_public' ? 'pending_public' : 'public');
    } catch (e: any) { toast.error(e?.response?.data?.message || 'Could not go live. Try again.'); }
    finally { setBusy(false); }
  };

  const addRates = () => navigate(setupPath, { state: { publish: true } });
  const upload = () => navigate('/addprice', { state: { upload: true, from: '/overview' } });

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-slate-900/50 p-4 backdrop-blur-sm sm:items-center" style={pinStyle}
      onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div role="dialog" aria-modal="true" aria-labelledby="goLiveTitle"
        className={`relative w-full rounded-3xl bg-white shadow-2xl dark:bg-[#0d2438] ${business ? 'max-w-2xl' : 'max-w-sm'}`}>
        <button type="button" onClick={result ? finish : onClose} aria-label="Close" className="absolute right-3 top-3 rounded-full p-1.5 text-slate-500 hover:bg-white/70 dark:hover:bg-white/10"><X size={18} /></button>
        {result ? (
          <div role="status" className="flex flex-col items-center gap-2 px-6 py-8 text-center">
            <motion.div initial={{ scale: 0.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ duration: 0.4 }}><Chill className="h-32" /></motion.div>
            <p className="text-sm font-bold text-[color:var(--a600,#7c3aed)] dark:text-violet-300">Relax and chill, we've got it from here.</p>
            <p id="goLiveTitle" className="text-2xl font-black text-slate-900 dark:text-white">{result === 'checking' ? 'Your KYC is with us' : result !== 'public' ? 'Your public rates are saved!' : already ? "You're already public" : "Congratulations, you're live!"}</p>
            <p className="text-sm text-slate-600 dark:text-slate-300">
              {result === 'checking' ? 'We are checking it (8–10 hours). We will notify you once it is verified.' : result === 'public' ? 'You are now visible to every shipper. Put your feet up, we will ping you when one books.' : 'We are checking your KYC (8–10 hours). Your rates go public the moment it is approved, and we will notify you.'}
            </p>
            <button type="button" className={`${BUTTON} mt-2 bg-[var(--a600,#7c3aed)] px-8 text-white`} onClick={finish}>Done</button>
          </div>
        ) : (
          <>
            <div className="rounded-t-3xl bg-[color:var(--a100,#ede9fe)] px-5 py-4 sm:px-6 dark:bg-white/5">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <p id="goLiveTitle" className="pr-8 text-xl font-black leading-tight text-slate-900 dark:text-white">{business ? 'Which rates should go public?' : 'Make your rates public?'}</p>
                  <p className={`mt-1.5 flex items-start gap-1.5 ${NOTE}`}>
                    <Lock size={13} className="mt-0.5 flex-none" />
                    {business ? 'Your contracts with other shippers stay private.' : 'Rates you set specially for one shipper stay private.'}
                  </p>
                </div>
                {!kycLocked && business && (
                  <div className="flex flex-none items-center gap-2 sm:mr-8 sm:w-40 sm:flex-col sm:gap-1 sm:text-center">
                    <Chill className="h-16 flex-none" />
                    <p className="text-xs font-bold leading-snug text-[color:var(--a700,#6d28d9)] dark:text-violet-300">
                      KYC verified. Relax, we've got you now.
                    </p>
                  </div>
                )}
              </div>
            </div>

            {business && <PrivacyDiagram className="mx-auto mt-3 hidden w-full max-w-xs sm:block" />}

            {kycTodo ? (
              <div className="p-5 sm:px-6">
                <div className={`${PANEL} items-center gap-2 text-center`}>
                  <p className={HEADING}>Finish your KYC to go public</p>
                  <button type="button" className={`${BUTTON} mt-2 bg-[var(--a600,#7c3aed)] px-8 text-white`} onClick={onNeedKyc}>Start KYC <ArrowRight size={15} /></button>
                </div>
              </div>
            ) : (
              <div className={`grid gap-3 p-5 sm:px-6 ${business ? 'sm:grid-cols-2' : ''}`}>
                <div className={PANEL}>
                  <p className={HEADING}>{business ? 'Current contract' : 'Current rates'}</p>
                  {business && (
                    <select aria-label="Contract with" value={selected} onChange={(e) => setPicked(e.target.value)}
                      className="mt-2 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-900 dark:border-white/20 dark:bg-[#0d2438] dark:text-white">
                      {options.length !== 1 && <option value="">Choose a shipper…</option>}
                      {options.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
                    </select>
                  )}
                  <p className={`mb-3 mt-2 ${NOTE}`}>{needsSetup ? 'Add your rates. They go public when you save.' : business ? 'These prices will be visible to all shippers.' : 'Every shipper can see your lane rates and book you.'}</p>
                  {!needsSetup && (!business || selected) && <Link to={business ? viewPath : '/profile/rates/edit'} state={{ from: '/overview' }} className="mb-3 mt-1 self-start text-xs font-bold text-[color:var(--a600,#7c3aed)] underline underline-offset-2 dark:text-violet-300">View rates</Link>}
                  <button type="button" className={`${BUTTON} bg-[var(--a600,#7c3aed)] text-white`} disabled={busy || (!needsSetup && business && !selected)} onClick={needsSetup ? addRates : goLive}>{needsSetup ? 'Add rates' : business && !selected ? 'Choose a shipper first' : 'Make public'} <ArrowRight size={15} /></button>
                </div>

                {business && (
                  <div className={PANEL}>
                    <p className={HEADING}>New contract</p>
                    <p className={`mb-3 mt-2 ${NOTE}`}>A different one for the public. Upload it, check what we read, then make it public.</p>
                    <button type="button" className={`${BUTTON} border border-[var(--a600,#7c3aed)] text-[color:var(--a600,#7c3aed)] dark:text-violet-300`} disabled={busy} onClick={upload}>Upload <ArrowRight size={15} /></button>
                  </div>
                )}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
};

export default GoLiveChoices;
