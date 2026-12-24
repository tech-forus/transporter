import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import axios from 'axios';
import toast from 'react-hot-toast';
import { Check, Globe, Hourglass, Lock, Users } from 'lucide-react';
import { API_BASE_URL } from '../config/apiConfig';
import { useInviterName } from '../hooks/useInviterName';
import { useRateSetup } from '../hooks/useRateSetup';

axios.defaults.withCredentials = true;

// Marketing figure shown on the Go-public card (product decision). Not read from the DB.
const WAITING_SHIPPERS_LABEL = '1000+';

export interface PublicStatus {
  eligible: boolean;
  accountType: 'business' | 'individual';
  visibility: 'private' | 'pending_public' | 'public' | 'rejected';
  rejectionReason: string;
  shipperCount: number;
  // Admin approval waits for verified KYC; the card says what it is waiting on.
  kycStatus?: 'not_started' | 'submitted' | 'verified' | 'rejected' | 'exempt';
}

// KYC filled and awaiting our review: Go public stays clickable and answers with this instead of "finish KYC".
export const KYC_REVIEW_MSG = 'Please wait while your KYC is being updated. It takes 8–10 hours at most.';
export const showKycReviewWait = () => { toast(KYC_REVIEW_MSG, { id: 'kyc-review-wait', icon: '⏳', duration: 6000 }); };

// Anything on the page (e.g. the dashboard Refresh button) can dispatch this to refetch the card.
export const PUBLIC_STATUS_REFRESH_EVENT = 'fc:public-status-refresh';
// While a request waits for the admin, check this often so the decision shows up by itself.
const PENDING_POLL_MS = 15000;

export function usePublicStatus() {
  const [status, setStatus] = useState<PublicStatus | null>(null);
  const refresh = useCallback(async () => {
    try { setStatus((await axios.get(`${API_BASE_URL}/api/transporter/public/status`)).data.data); }
    catch { /* card stays hidden */ }
  }, []);
  useEffect(() => { refresh(); }, [refresh]);

  // Live: refetch when the tab/window is focused again or something asks for it.
  useEffect(() => {
    const onVisible = () => { if (document.visibilityState === 'visible') refresh(); };
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener(PUBLIC_STATUS_REFRESH_EVENT, refresh);
    return () => {
      window.removeEventListener('focus', refresh);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener(PUBLIC_STATUS_REFRESH_EVENT, refresh);
    };
  }, [refresh]);

  // Poll only while waiting for the admin's decision (nothing else changes on its own).
  const waiting = status?.visibility === 'pending_public';
  useEffect(() => {
    if (!waiting) return undefined;
    const id = setInterval(() => { if (document.visibilityState === 'visible') refresh(); }, PENDING_POLL_MS);
    return () => clearInterval(id);
  }, [waiting, refresh]);

  return { status, refresh };
}

// linkId: publish the rates of that shipper's contract instead of the main rate card.
// whenVerified: if KYC is not verified yet, remember the choice and go live on approval.
export async function requestGoPublic(linkId?: string, whenVerified?: boolean): Promise<string> {
  const r = await axios.post(`${API_BASE_URL}/api/transporter/public/request`, { ...(linkId ? { linkId } : {}), ...(whenVerified ? { whenVerified } : {}) });
  return r.data.data.visibility as string;
}

// An aggregator (My transporters) makes only the chosen courier lines public.
export async function requestGoPublicLines(lineIds: string[]): Promise<void> {
  await axios.post(`${API_BASE_URL}/api/transporter/public/request`, { lineIds });
}

// Undo "Go public" while it is still waiting for approval.
export async function cancelGoPublicRequest(): Promise<void> {
  await axios.post(`${API_BASE_URL}/api/transporter/public/cancel`);
}

// Approval needs verified KYC, so say exactly what the request is waiting on.
function pendingKycNote(kyc: PublicStatus['kycStatus']): { text: string; link?: string } {
  if (kyc === 'verified') return { text: 'Your KYC is verified. Waiting for the final approval.' };
  if (kyc === 'submitted') return { text: 'Your KYC documents are under review. We approve public listings once KYC is verified.' };
  if (kyc === 'rejected') return { text: 'A KYC document needs fixing. Approval can happen only after KYC is verified.', link: '/transporter-kyc' };
  return { text: 'Complete your KYC to get approved. We approve public listings once KYC is verified.', link: '/transporter-kyc' };
}

// Shown on Profile and Dashboard for transporters who joined through a shipper's invite.
// Legacy transporters (not eligible) never see it.
// `strip`: Profile's quiet one-line status (neutral, no marketing figure); otherwise like `wide`.
const GoPublicCard: React.FC<{ banner?: boolean; sidebar?: boolean; wide?: boolean; strip?: boolean }> = ({ banner, sidebar, wide: wideProp, strip }) => {
  const wide = wideProp || strip;
  const { status, refresh } = usePublicStatus();
  const { needsSetup, setupPath, isAggregator } = useRateSetup();
  const [busy, setBusy] = useState(false);
  const inviter = useInviterName();
  const navigate = useNavigate();

  // Tell the transporter the moment the admin decides while this page is open.
  const prevVisibility = useRef<string | null>(null);
  useEffect(() => {
    const v = status?.visibility;
    if (!v) return;
    if (prevVisibility.current === 'pending_public') {
      if (v === 'public') toast.success("You're public! Every shipper can now find and book you.");
      else if (v === 'rejected') toast.error('Your request to go public was not approved. See the details on the card.');
    }
    prevVisibility.current = v;
  }, [status?.visibility]);

  if (!status || !status.eligible) return null;

  const go = async () => {
    if (status.kycStatus === 'submitted') { showKycReviewWait(); return; }
    setBusy(true);
    try { await requestGoPublic(); toast.success("You're live! Shippers can now find and book you."); await refresh(); }
    catch (e: any) { toast.error(e?.response?.data?.message || 'Could not submit.'); }
    finally { setBusy(false); }
  };
  const withdraw = async () => {
    setBusy(true);
    try { await cancelGoPublicRequest(); toast.success('Request withdrawn'); await refresh(); }
    catch (e: any) { toast.error(e?.response?.data?.message || 'Could not withdraw the request.'); await refresh(); }
    finally { setBusy(false); }
  };
  const wrap = (children: React.ReactNode, tone: string) => (
    <div className={banner ? 'mx-auto max-w-6xl px-4 pt-4' : ''}>
      <div className={`grid grid-cols-1 items-center gap-3 rounded-2xl border p-4 ${sidebar ? '' : 'sm:grid-cols-[1fr_auto]'} ${tone}`}>{children}</div>
    </div>
  );

  const v = status.visibility;
  // Once they have chosen to go public, the page strips say nothing more about it.
  if (strip && (v === 'public' || v === 'pending_public')) return null;
  // The admin approves a public listing only after KYC is verified, so say so before they ask.
  const kycPending = !!status.kycStatus && status.kycStatus !== 'verified' && status.kycStatus !== 'exempt';
  const underReview = status.kycStatus === 'submitted';
  const kycLocked = kycPending && !underReview; // not filled or rejected: the button stays disabled
  if (v === 'public') {
    return wrap(
      <>
        <div><b>You're public.</b> <span className="text-sm">Every shipper can now see and book your rates.</span></div>
        <Link to="/profile/rates/edit" className="rounded-lg border border-emerald-200 bg-white px-3 py-1.5 text-xs font-bold text-emerald-700">Edit rates</Link>
      </>, 'border-emerald-200 bg-emerald-50 text-emerald-900');
  }
  if (v === 'pending_public') {
    const kycNote = pendingKycNote(status.kycStatus);
    const steps = [
      { label: 'Submitted', state: 'done' },
      { label: 'Under review', state: 'now' },
      { label: "You're public", state: 'next' },
    ] as const;
    if (wide) {
      return (
        <div className="flex flex-wrap items-center gap-x-6 gap-y-3 rounded-2xl border border-blue-200 bg-blue-50 px-5 py-3 text-slate-900 dark:border-[#1d3f5c] dark:bg-[#0d2438] dark:text-white">
          <span className="flex h-9 w-9 flex-none items-center justify-center rounded-full bg-blue-600 text-white"><Hourglass size={18} /></span>
          <div className="min-w-[220px] flex-1">
            <div className="text-sm font-black">Request submitted. Awaiting approval.</div>
            <div className="text-xs text-slate-600 dark:text-[#a6c1db]">
              {kycNote.text}{kycNote.link && <> <Link to={kycNote.link} className="underline underline-offset-2">Open KYC</Link></>}
            </div>
          </div>
          <ol className="flex items-center gap-3 text-xs font-bold">
            {steps.map((s, i) => (
              <li key={s.label} className="flex items-center gap-1.5">
                <span className={`flex h-5 w-5 items-center justify-center rounded-full text-[10px] font-black ${s.state === 'done' ? 'bg-emerald-500 text-white' : s.state === 'now' ? 'bg-blue-600 text-white ring-2 ring-blue-200' : 'bg-white text-slate-400 ring-1 ring-slate-200 dark:bg-transparent'}`}>{s.state === 'done' ? <Check size={12} /> : i + 1}</span>
                <span className={s.state === 'next' ? 'text-slate-400' : ''}>{s.label}</span>
              </li>
            ))}
          </ol>
          <button onClick={withdraw} disabled={busy} className="text-xs font-semibold text-blue-700 underline underline-offset-2 disabled:opacity-60 dark:text-blue-300">Withdraw request</button>
        </div>
      );
    }
    return (
      <div className={banner ? 'mx-auto max-w-6xl px-4 pt-4' : ''}>
        <div className="rounded-2xl border border-blue-200 bg-blue-50 p-5 text-slate-900 dark:border-[#1d3f5c] dark:bg-[#0d2438] dark:text-white">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 flex-none items-center justify-center rounded-full bg-blue-600 text-white"><Hourglass size={18} /></span>
            <div>
              <div className="text-base font-black leading-tight">Request submitted!</div>
              <div className="text-sm text-slate-600 dark:text-[#a6c1db]"><b>Awaiting approval.</b> We're reviewing your profile.</div>
            </div>
          </div>
          <ol className="mt-4 flex items-center">
            {steps.map((s, i) => (
              <li key={s.label} className="flex flex-1 items-center last:flex-none">
                <span className="flex items-center gap-1.5">
                  <span className={`flex h-6 w-6 flex-none items-center justify-center rounded-full text-[11px] font-black ${s.state === 'done' ? 'bg-emerald-500 text-white' : s.state === 'now' ? 'bg-blue-600 text-white ring-4 ring-blue-200' : 'bg-white text-slate-400 ring-1 ring-slate-200 dark:bg-transparent'}`}>
                    {s.state === 'done' ? <Check size={14} /> : i + 1}
                  </span>
                  <span className={`text-xs font-bold ${s.state === 'next' ? 'text-slate-400' : 'text-slate-800 dark:text-white'}`}>{s.label}</span>
                </span>
                {i < steps.length - 1 && <span className={`mx-2 h-0.5 flex-1 rounded ${s.state === 'done' ? 'bg-emerald-400' : 'bg-blue-200'}`} />}
              </li>
            ))}
          </ol>
          <p className="mt-3 text-xs text-slate-600 dark:text-[#a6c1db]">Once approved, every shipper on FreightCompare can find and book you.</p>
          <p className="mt-1.5 rounded-lg bg-white px-3 py-2 text-xs font-medium text-slate-700 ring-1 ring-blue-200 dark:bg-white/5 dark:text-[#c9dbec] dark:ring-[#1d3f5c]">
            {kycNote.text}
            {kycNote.link && <> <Link to={kycNote.link} className="underline underline-offset-2">Open KYC</Link></>}
          </p>
          <button onClick={withdraw} disabled={busy} className="mt-2 text-xs font-semibold text-blue-700 underline underline-offset-2 hover:text-blue-800 disabled:opacity-60 dark:text-blue-300">Withdraw request</button>
        </div>
      </div>
    );
  }
  if (strip) {
    const text = v === 'rejected'
      ? `Your last request wasn't approved${status.rejectionReason ? `: ${status.rejectionReason}` : ''}. Update your info and try again.`
      : needsSetup
        ? `Upload your rate contract with ${inviter || 'your shipper'} and your pincode list, so you can start receiving bookings from them.`
        : underReview
          ? `Private: only your inviting shipper sees you. ${KYC_REVIEW_MSG}`
          : 'Private: only your inviting shipper sees you. Go public so every shipper can find and book you.';
    return (
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-2xl border border-slate-200 bg-white px-5 py-3 dark:border-[#1d3f5c] dark:bg-[#0d2438]">
        <span className={`h-2 w-2 flex-none rounded-full ${v === 'rejected' ? 'bg-red-500' : 'bg-amber-500'}`} />
        <p className="min-w-[240px] flex-1 text-sm text-slate-700 dark:text-[#c9dbec]">{text}</p>
        <div className="flex flex-none items-center gap-4">
          {needsSetup ? (
            <Link to={setupPath} className="rounded-lg bg-blue-600 px-4 py-1.5 text-sm font-semibold text-white hover:bg-blue-700">Set up rates</Link>
          ) : isAggregator ? (
            // One place for both: My transporters picks which transporters go public and opens each one's rates review.
            <>
              <Link to="/lines" className="text-sm font-medium text-slate-600 hover:text-blue-700 dark:text-[#8fb0cf]">Review rates</Link>
              <Link to="/lines" className="rounded-lg bg-blue-600 px-4 py-1.5 text-sm font-semibold text-white hover:bg-blue-700">Go public</Link>
            </>
          ) : (
            <>
              <Link to="/profile/rates/edit" className="text-sm font-medium text-slate-600 hover:text-blue-700 dark:text-[#8fb0cf]">Review rates</Link>
              <button onClick={kycLocked ? () => navigate('/transporter-kyc') : go} disabled={busy} className="rounded-lg bg-blue-600 px-4 py-1.5 text-sm font-semibold text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-40">Go public</button>
            </>
          )}
        </div>
      </div>
    );
  }
  if (wide) {
    return (
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl bg-blue-600 px-4 py-2 text-white">
        <span className="flex items-baseline gap-2 whitespace-nowrap">
          <span className="text-xl font-bold leading-none tracking-tight">{WAITING_SHIPPERS_LABEL}</span>
          <span className="text-[11px] font-semibold uppercase tracking-wider text-blue-100">shippers are waiting</span>
        </span>
        <p className="min-w-[240px] flex-1 text-xs text-blue-50">
          {v === 'rejected'
            ? `Your last request wasn't approved${status.rejectionReason ? `: ${status.rejectionReason}` : ''}. Update your info and try again.`
            : needsSetup
              ? 'Add your rates first: shippers need prices to book you. After going public, every shipper can find and book you.'
              : underReview
                ? `Today only your inviting shipper sees you. ${KYC_REVIEW_MSG}`
              : kycPending
                ? 'Today only your inviting shipper sees you. Finish KYC to go live.'
                : 'Today only your inviting shipper sees you. After going public, every shipper can find and book you.'}
        </p>
        <div className="flex flex-none gap-2">
          {needsSetup ? (
            <Link to={setupPath} className="rounded-md bg-white px-3.5 py-1 text-xs font-semibold text-blue-700 hover:bg-blue-50">Set up rates</Link>
          ) : (
            <>
              <button onClick={go} disabled={busy || kycLocked} title={kycLocked ? 'Finish KYC to go live' : undefined} className="rounded-md bg-white px-3.5 py-1 text-xs font-semibold text-blue-700 hover:bg-blue-50 disabled:cursor-not-allowed disabled:opacity-40">Go public</button>
              <Link to="/profile/rates/edit" className="rounded-md px-3.5 py-1 text-xs font-semibold text-white ring-1 ring-white/40 hover:bg-white/10">Review rates</Link>
            </>
          )}
        </div>
      </div>
    );
  }
  return (
    <div className={banner ? 'mx-auto max-w-6xl px-4 pt-4' : ''}>
      <div className="rounded-xl bg-blue-600 p-4 text-white">
        <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-blue-100">
          <Users size={12} /> Shippers are waiting
        </div>
        <div className="mt-2 flex items-center gap-3">
          <span className="text-3xl font-bold leading-none tracking-tight">{WAITING_SHIPPERS_LABEL}</span>
          <span className="text-sm font-medium leading-snug text-blue-100" style={{ textWrap: 'balance' }}>shippers want to book<br />transporters like you</span>
        </div>
        <p className="mt-2 text-xs text-blue-100">
          {v === 'rejected'
            ? `Your last request wasn't approved${status.rejectionReason ? `: ${status.rejectionReason}` : ''}. Update your info and try again.`
            : 'Right now, only the shipper who invited you can see your rates. Go public and get found by all of them.'}
        </p>
        <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
          <div className="rounded-lg bg-white/10 p-2.5 ring-1 ring-white/20">
            <div className="flex items-center gap-1 font-semibold"><Lock size={12} /> Today</div>
            <div className="mt-0.5 text-blue-100">Only your inviting shipper sees you</div>
          </div>
          <div className="rounded-lg bg-white/10 p-2.5 ring-1 ring-white/20">
            <div className="flex items-center gap-1 font-semibold"><Globe size={12} /> After going public</div>
            <div className="mt-0.5 text-blue-100">Every shipper can find &amp; book you</div>
          </div>
        </div>
        {needsSetup ? (
          // Nothing for shippers to book yet — rates come before going public.
          <div className="mt-3">
            <p className="mb-2 text-xs text-blue-100">Add your rates first. Shippers need prices to book you.</p>
            <Link to={setupPath} className="block rounded-lg bg-white px-4 py-2 text-center text-sm font-semibold text-blue-700 hover:bg-blue-50">Set up rates</Link>
          </div>
        ) : (
          <div className="mt-3 grid grid-cols-2 gap-2">
            <button onClick={go} disabled={busy || kycLocked} title={kycLocked ? 'Finish KYC to go live' : undefined} className="rounded-lg bg-white px-4 py-2 text-sm font-semibold text-blue-700 hover:bg-blue-50 disabled:cursor-not-allowed disabled:opacity-40">Go public</button>
            <Link to="/profile/rates/edit" className="rounded-lg px-4 py-2 text-center text-sm font-semibold text-white ring-1 ring-white/40 hover:bg-white/10">Review rates</Link>
          </div>
        )}
      </div>
    </div>
  );
};

export default GoPublicCard;
