// The owner's courier list as one table: a row per courier, each fact edited in its own cell. Only a missing REQUIRED step
// (and a public-listing request) gets a filled button. Going public is the account's request, so it sits once above the table.
import { Fragment, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import axios from 'axios';
import toast from 'react-hot-toast';
import { Lock } from 'lucide-react';
import { API_BASE_URL } from '../../config/apiConfig';
import { useAuth } from '../../hooks/useAuth';
import { hasRatesDraft } from '../../utils/ratesDraft';
import { usePublicStatus, requestGoPublic, cancelGoPublicRequest, showKycReviewWait, KYC_REVIEW_MSG } from '../GoPublicCard';
import LineCard, { type Line } from './LineCard';
import { PincodesCell, TrackingCell, PRIMARY, QUIET } from './LineCells';

interface Props {
  lines: Line[];
  openByLine: Record<string, number>;
  onChanged: () => void;
  /** The shipper whose invite brought this organisation in: the only one who sees a private courier. */
  invitedBy?: string | null;
}

/** What still stops shippers from seeing this courier: they need its pincodes and its rates. */
export const missingFor = (l: Line) => [
  ...(l.coverage.pincodes === 0 ? ['pincodes'] : []),
  ...(l.ratesStatus === 'none' ? ['rates'] : []),
];

// A real grid: every cell has a border, so columns read straight down and rows straight across.
const GRID = 'border border-slate-200 dark:border-[#1d3f5c]';
const th = `${GRID} whitespace-nowrap px-3 py-2 text-left text-[10px] font-bold uppercase tracking-wider text-slate-500`;
const td = `${GRID} px-3 py-2 align-middle`;
const day = (iso: string) => new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
// Colour is spent only on what needs the owner: red = blocks shippers, amber = needs attention soon. A healthy state is plain
// text with a small dot, so the eye lands on problems and on the one filled button.
const dot = (c: string) => <span className={`inline-block h-1.5 w-1.5 flex-none rounded-full ${c}`} />;
const state = (text: string, c: string, tone = 'text-slate-700 dark:text-slate-200', title?: string) =>
  <span className={`inline-flex items-center gap-1.5 whitespace-nowrap font-semibold ${tone}`} title={title}>{dot(c)}{text}</span>;
const OK = 'bg-emerald-500';
const IDLE = 'bg-slate-400';
const WARN = 'bg-amber-500';
const BAD = 'bg-red-500';
const WARN_TXT = 'text-amber-700';
const BAD_TXT = 'text-red-700';
export default function LinesTable({ lines, openByLine, onChanged, invitedBy }: Props) {
  const { loginWithToken } = useAuth();
  const navigate = useNavigate();
  // Which row shows its old-style login and people (see LineCard).
  const [open, setOpen] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const { status: pub, refresh: refreshPub } = usePublicStatus();
  const [pubBusy, setPubBusy] = useState(false);
  const [confirmPublic, setConfirmPublic] = useState(false);

  const manageRates = async (l: Line) => {
    setBusy(l._id);
    try {
      const r = await axios.post(`${API_BASE_URL}/api/transporter/lines/${l._id}/manage-token`);
      loginWithToken(r.data.token);
      navigate('/profile/rates');
    } catch (e: any) { toast.error(e?.response?.data?.message || "Could not open this courier's rates."); setBusy(null); }
  };
  const goPublic = async (withdraw = false) => {
    setPubBusy(true);
    try {
      if (withdraw) { await cancelGoPublicRequest(); toast.success('Request withdrawn'); }
      else { await requestGoPublic(); toast.success("You're live! Shippers can now find your transporters."); }
      await refreshPub();
    } catch (e: any) { toast.error(e?.response?.data?.message || 'Could not go live. Try again.'); await refreshPub(); }
    finally { setPubBusy(false); }
  };
  if (lines.length === 0) return null;

  const anyPrivate = lines.some((l) => l.listing === 'invited' && missingFor(l).length === 0);
  const v = pub?.visibility;
  const who = invitedBy || 'the shipper who invited you';
  const underReview = pub?.kycStatus === 'submitted';
  const kycLocked = !!pub && !underReview && pub.kycStatus !== 'verified' && pub.kycStatus !== 'exempt';

  return (
    <div className="space-y-2">
      {anyPrivate && (
        <div role="status" className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border border-slate-200 dark:border-[#1d3f5c] bg-white dark:bg-[#0d2438] px-4 py-2.5 text-xs text-slate-700 dark:text-slate-200">
          <Lock size={14} className="flex-none" />
          {v === 'pending_public'
            ? <><span className="flex-1"><b>Public listing pending admin approval.</b> Until then only {who} sees these transporters.</span>
                <button type="button" disabled={pubBusy} onClick={() => goPublic(true)} className={QUIET}>Withdraw request</button></>
            : <><span className="flex-1">
                  <b>Only {who} sees these transporters.</b>{kycLocked && <> Finish KYC to go live.</>}{underReview && <> {KYC_REVIEW_MSG}</>} After going public, other shippers see one when it is cheaper than their own vendors (or always, if they have none).
                  {v === 'rejected' && pub?.rejectionReason && <span className="block text-red-700">Last request not approved: {pub.rejectionReason}</span>}
                </span>
                <button type="button" disabled={pubBusy || confirmPublic || kycLocked} title={kycLocked ? 'Finish KYC to go live' : undefined} onClick={() => (underReview ? showKycReviewWait() : setConfirmPublic(true))} className={PRIMARY}>{'Go public'}</button></>}
          {/* Every shipper will see the current rates, so offer a last look at them before the request goes out. */}
          {confirmPublic && v !== 'pending_public' && (
            <div role="alertdialog" aria-label="Review rates before going public" className="basis-full rounded-lg border border-slate-200 dark:border-[#1d3f5c] bg-slate-50 dark:bg-[#0b1b2b] p-3">
              <p className="font-bold text-slate-900 dark:text-white">Your main rates will be public. Review them first?</p>
              <ul className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1">
                {lines.filter((l) => missingFor(l).length === 0).map((l) => (
                  <li key={l._id}>
                    <button type="button" disabled={busy === l._id} onClick={() => manageRates(l)} className="font-bold text-blue-700 hover:underline disabled:opacity-60">Review {l.courier || l.companyName} rates</button>
                  </li>
                ))}
              </ul>
              <div className="mt-2 flex gap-2">
                <button type="button" disabled={pubBusy} onClick={async () => { await goPublic(); setConfirmPublic(false); }} className={PRIMARY}>Rates are correct, go public</button>
                <button type="button" disabled={pubBusy} onClick={() => setConfirmPublic(false)} className="text-xs font-bold text-slate-600">Cancel</button>
              </div>
            </div>
          )}
        </div>
      )}

      <div className="overflow-x-auto bg-white dark:bg-[#0d2438]">
        <table className="w-full min-w-[900px] table-fixed border-collapse text-xs">
          <colgroup>
            <col /><col className="w-[170px]" /><col className="w-[210px]" /><col className="w-[190px]" /><col className="w-[240px]" /><col className="w-[120px]" />
          </colgroup>
          <thead className="bg-slate-100 dark:bg-[#0b1b2b]">
            <tr>
              <th className={th}>Transporter</th>
              <th className={th}>Status</th>
              <th className={th}>Pincodes</th>
              <th className={th}>Rates</th>
              <th className={th}>Tracking link</th>
              <th className={`${th} text-right`}>Open bookings</th>
            </tr>
          </thead>
          <tbody>
            {lines.map((l) => {
              const missing = missingFor(l);
              const isOpen = open === l._id;
              const openCount = openByLine[l._id] ?? 0;
              const hasExtras = l.ownLogin !== false || l.team.length > 0;
              return (
                <Fragment key={l._id}>
                  <tr>
                    <td className={td}>
                      <p className="truncate text-sm font-bold text-slate-900 dark:text-white" title={`Shippers see it as "${l.companyName}"`}>{l.courier || l.companyName}</p>
                      {hasExtras && <button type="button" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : l._id)} className={QUIET}>{isOpen ? 'Hide login and people' : 'Login and people'}</button>}
                    </td>
                    <td className={td}>
                      {missing.length > 0 ? state('Not live', BAD, BAD_TXT, `Missing: ${missing.join(', ')}`)
                        : l.kycStatus === 'rejected' ? state('KYC rejected', BAD, BAD_TXT)
                        : l.listing === 'invited' ? state(v === 'pending_public' ? 'Private · approval pending' : 'Private', IDLE, undefined, `Only ${who} sees it`)
                        : l.listing === 'kyc' ? state('Waiting for KYC', WARN, WARN_TXT, 'Shown to all shippers once your KYC is verified')
                        : state('Live', OK)}
                    </td>
                    <td className={td}><PincodesCell line={l} onChanged={onChanged} /></td>
                    <td className={td} title={l.ratesUpdatedAt && l.ratesUpdatedBy ? `Updated ${day(l.ratesUpdatedAt)} by ${l.ratesUpdatedBy.name}` : undefined}>
                      <div className="flex flex-wrap items-center gap-2">
                        {l.ratesStatus === 'ok' && state('OK', OK)}
                        {l.ratesStatus === 'stale' && state('Stale 90+ days', WARN, WARN_TXT)}
                        {/* Pincodes come first, so this is the filled button only once they are in. */}
                        <button type="button" disabled={busy === l._id} onClick={() => manageRates(l)} className={l.ratesStatus === 'none' && l.coverage.pincodes > 0 ? PRIMARY : QUIET}>
                          {l.ratesStatus === 'none' ? 'Add rates' : l.ratesStatus === 'stale' ? 'Update' : 'Manage'}
                        </button>
                        {hasRatesDraft(l._id) && <span className={`text-[11px] font-semibold ${WARN_TXT}`}>Draft unpublished</span>}
                      </div>
                    </td>
                    <td className={td}><TrackingCell line={l} onChanged={onChanged} /></td>
                    <td className={`${td} text-right tabular-nums`}>
                      {openCount > 0 ? <Link to={`/bookings?courier=${l._id}`} className="font-bold text-blue-700 hover:underline" title="Open these bookings">{openCount}</Link> : <span className="text-slate-400">0</span>}
                    </td>
                  </tr>
                  {isOpen && hasExtras && (
                    <tr className="bg-slate-50 dark:bg-[#0b1b2b]">
                      <td colSpan={6} className={`${GRID} p-3`}><LineCard line={l} onChanged={onChanged} /></td>
                    </tr>
                  )}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
