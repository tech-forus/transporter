// src/pages/BookingsPage.tsx
//
// Real-time(ish) view of bookings shippers have made against this
// transporter's account via the "Book Now" flow — closes the loop that
// previously ended at an email into the transporter's inbox. Polls rather
// than pushes (see brainstorming discussion): simple, no new infra, and a
// human checking a dashboard tab doesn't need sub-second delivery.

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link, useSearchParams } from 'react-router-dom';
import axios from 'axios';
import toast from 'react-hot-toast';
import {
  RefreshCw, ChevronDown, MoreHorizontal, Trash2, Mail, Phone,
  CheckCircle2, XCircle, ThumbsUp, Bell, Eye, X,
  ArrowRight, Download, Search, FileText,
  Hourglass, Truck, PackageCheck, Layers, ScanLine, Copy,
} from 'lucide-react';
import { useRateSetup } from '../hooks/useRateSetup';
import GoPublicCard, { PUBLIC_STATUS_REFRESH_EVENT, usePublicStatus } from '../components/GoPublicCard';
import CopyableAddress from '../components/CopyableAddress';
import { useAuth } from '../hooks/useAuth';
import BookingActions from '../components/BookingActions';
import AggregatorBanner from '../components/lines/AggregatorBanner';
import { API_BASE_URL } from '../config/apiConfig';
import { useReportIframeHeight } from '../hooks/useReportIframeHeight';
import { useModalIframePin } from '../hooks/useModalIframePin';
import { useKyc, useClaimKycBanner } from '../components/KycGate';

axios.defaults.withCredentials = true;

const POLL_INTERVAL_MS = 20000;
// A pending booking younger than this gets a "New" badge — cheap, self-
// contained way to flag recent arrivals without tracking a last-seen
// timestamp per transporter.
const NEW_BADGE_WINDOW_MS = 10 * 60 * 1000;

interface ShipperInfo {
  _id: string;
  firstName?: string;
  lastName?: string;
  companyName?: string;
  email?: string;
  // customers.phone is stored as Number in Mongo — comes back from the API
  // as a number, not a string (confirmed live; see digitsOnly below).
  phone?: string | number;
}

interface BookingBox {
  boxNo?: string;
  count?: number;
  length?: number;
  width?: number;
  height?: number;
  weight?: number;
  description?: string;
}

interface Booking {
  _id: string;
  // Organisation view (linesMode): which courier line this booking belongs to.
  lineId?: string;
  line?: string;
  bookingCode: string;
  customerID: ShipperInfo | null;
  pickupPincode: string;
  dropPincode: string;
  pickupAddress?: string;
  dropAddress?: string;
  pickupDate?: string;
  pickupTime?: string;
  reversePickup?: boolean;
  dimensionUnit?: 'cm' | 'inch';
  boxes?: BookingBox[];
  totalBoxes: number;
  totalChargeableWeight: number;
  invoiceValue: number;
  freightCharge: number;
  customerContactName?: string;
  customerContactPhone?: string;
  customerContactEmail?: string;
  transporterAckStatus: 'pending' | 'acknowledged' | 'confirmed' | 'declined';
  transporterDeclineReason?: string;
  ackDueAt?: string; // the 24 h to accept or decline (backend services/bookingFlow.js); after it the booking closes
  ackExpired?: boolean; // closed because nobody answered within 24 h
  // WhatsApp team relay: who tapped Accept on WhatsApp, the shipment after acceptance, and files shared on WhatsApp.
  transporterAckBy?: string;
  shipmentStatus?: 'picked_up' | 'delivered' | 'completed' | 'cancelled';
  lrNumber?: string;
  podAt?: string;
  podIssue?: { text?: string; at?: string };
  deliveryRating?: { score?: number; comment?: string };
  whatsappRating?: { score?: number };
  invoiceNo?: string;
  ewayBillNo?: string;
  ewayBillValidUntil?: string; // YYYY-MM-DD, printed on the e-way bill
  paymentTerms?: 'paid' | 'to_pay' | 'tbb'; // who pays the freight (from Book Now)
  sharedFiles?: { fileId?: string; size?: number; expired?: boolean; filename: string; fromSide: 'shipper' | 'transporter'; status: string; kind?: 'lr' | 'box_slip' | 'pod' | 'freight_invoice' | 'packing_list' | 'invoice' | 'eway_bill'; at: string }[];
  createdAt: string;
}

// Same labels as the server (utils/invoiceNumbers.js PAYMENT_TERMS).
const PAYMENT_TERMS: Record<NonNullable<Booking['paymentTerms']>, string> = { paid: 'Paid (shipper pays)', to_pay: 'To pay (consignee pays on delivery)', tbb: 'To be billed (on credit)' };
const SHIPMENT_LABEL: Record<NonNullable<Booking['shipmentStatus']>, string> = {
  picked_up: 'LR issued', delivered: 'Delivered', completed: 'Completed', cancelled: 'Cancelled by shipper',
};
// Open a stored document: download with the login attached, then show it (PDF, photo) or save it (spreadsheet).
const openFile = async (bookingId: string, fileId: string, filename: string) => {
  try {
    const res = await axios.get(`${API_BASE_URL}/api/bookings/${bookingId}/transporter-files/${fileId}`, { responseType: 'blob', timeout: 60000 });
    const blob = res.data as Blob;
    const url = URL.createObjectURL(blob);
    if (/^(application\/pdf|image\/)/i.test(blob.type)) {
      window.open(url, '_blank', 'noopener');
    } else {
      const a = document.createElement('a');
      a.href = url; a.download = filename; document.body.appendChild(a); a.click(); a.remove();
    }
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  } catch {
    toast.error('This file is no longer available.');
  }
};

// Save a stored document to the computer (the open button shows it instead).
// Remove a file this team uploaded (the shipper is not messaged).
const deleteFile = async (bookingId: string, fileId: string, filename: string, done: () => void) => {
  if (!window.confirm(`Delete ${filename}? The shipper will no longer be able to open it.`)) return;
  try {
    await axios.delete(`${API_BASE_URL}/api/bookings/${bookingId}/portal/files/${fileId}`);
    toast.success('File deleted.');
    done();
  } catch (e: any) {
    toast.error(e?.response?.data?.message || 'Could not delete the file.');
  }
};

const saveFile = async (bookingId: string, fileId: string, filename: string) => {
  try {
    const res = await axios.get(`${API_BASE_URL}/api/bookings/${bookingId}/transporter-files/${fileId}`, { responseType: 'blob', timeout: 60000 });
    const url = URL.createObjectURL(res.data as Blob);
    const a = document.createElement('a');
    a.href = url; a.download = filename; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  } catch {
    toast.error('This file is no longer available.');
  }
};

// One PDF for the given bookings (server: POST /api/bookings/transporter/:id/summary-pdf): a summary page each, plus a register
// page when there are several. FreightCompare-branded, the same layout for every account.
const downloadBookingsPdf = async (transporterId: string, ids: string[]): Promise<boolean> => {
  try {
    const res = await axios.post(`${API_BASE_URL}/api/bookings/transporter/${transporterId}/summary-pdf`, { ids }, { responseType: 'blob', timeout: 120000 });
    const name = /filename="([^"]+)"/.exec(String(res.headers['content-disposition'] || ''))?.[1] || 'FreightCompare-bookings.pdf';
    const url = URL.createObjectURL(res.data as Blob);
    const a = document.createElement('a');
    a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
    return true;
  } catch (e: any) {
    // The error body is a blob here (responseType), so read its JSON message.
    const text = await (e?.response?.data as Blob | undefined)?.text?.().catch(() => '');
    toast.error((text && (() => { try { return JSON.parse(text).message; } catch { return ''; } })()) || 'Could not make the PDF. Please try again.');
    return false;
  }
};

const FILE_KIND: Record<string, string> = { lr: 'LR', box_slip: 'Box slip', pod: 'POD', freight_invoice: 'Freight invoice', packing_list: 'Packing list', invoice: 'Goods invoice', eway_bill: 'E-way bill' };
const fmtPhone = (p?: string) => (p && p.length === 12 ? `+91 ${p.slice(2, 7)} ${p.slice(7)}` : p || '');

// Fixed picker rather than free text — a decline reason is only useful if
// it's consistent enough to act on later (both for the shipper, once
// there's a page to show it on, and for FreightCompare's own ops).
const DECLINE_REASONS = [
  'Vehicle unavailable',
  "Route isn't covered right now",
  'Price too low',
  'Other',
];

// lucide-react has no brand glyphs by design — inline the real WhatsApp
// mark instead of a generic icon, same as BookNowModal.tsx does.
const WhatsAppIcon = ({ size = 14, className = '' }: { size?: number; className?: string }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" className={className}>
    <path d="M12.04 2c-5.46 0-9.91 4.45-9.91 9.91 0 1.75.46 3.45 1.32 4.95L2 22l5.25-1.38c1.45.79 3.08 1.21 4.79 1.21 5.46 0 9.91-4.45 9.91-9.91S17.5 2 12.04 2zm5.71 14.02c-.24.68-1.4 1.32-1.93 1.4-.5.08-1.12.11-1.81-.11-.42-.13-.95-.31-1.64-.6-2.9-1.25-4.79-4.17-4.93-4.36-.14-.19-1.17-1.56-1.17-2.98 0-1.42.75-2.12 1.01-2.41.27-.29.58-.36.78-.36h.56c.18 0 .42-.03.65.5.24.55.82 1.9.9 2.04.07.14.12.3.02.48-.1.19-.15.3-.29.46-.15.17-.31.38-.44.51-.15.15-.3.31-.13.6.17.29.75 1.23 1.6 1.99 1.1.98 2.03 1.29 2.32 1.43.29.15.46.13.63-.08.17-.2.72-.84.92-1.13.19-.29.39-.24.66-.14.27.1 1.7.8 1.99.95.29.14.48.22.55.34.07.13.07.72-.17 1.4z" />
  </svg>
);

// The pickup deadline; with no time given, the end of that day (not 00:00, which made "today, any time" look late all day).
const pickupMs = (b: { pickupDate?: string; pickupTime?: string }) =>
  b.pickupDate ? new Date(`${b.pickupDate}T${b.pickupTime || '23:59'}`).getTime() : NaN;
// Pickup urgency, per booking, only while it still waits on the transporter (reply or AWB): fixed steps, not a gradient.
// <= 3h amber, <= 2h orange, <= 1h red, past = late, > 24h late = stale (grey: red that never clears stops meaning anything).
// No pickup time given: the deadline is the end of that day, and today shows a neutral "time not given" (was read as 00:00 = late).
// Refreshed by the 20s poll (each poll re-renders), so no timer of its own.
type Urgency = { level: 'soon' | 'near' | 'now' | 'late' | 'stale' | 'notime'; pill: string };
const fmtSpan = (mins: number) => {
  if (mins < 60) return `${mins}m`;
  if (mins < 1440) return `${Math.floor(mins / 60)}h${mins % 60 ? ` ${mins % 60}m` : ''}`;
  const d = Math.floor(mins / 1440), h = Math.floor((mins % 1440) / 60);
  return `${d}d${h ? ` ${h}h` : ''}`;
};
const urgencyOf = (b: Booking, stage: Stage): Urgency | null => {
  if (stage !== 'pendingAccept' && stage !== 'awaitingLr') return null;
  const noTime = !b.pickupTime;
  const t = pickupMs(b);
  if (!Number.isFinite(t)) return null;
  const mins = Math.round((t - Date.now()) / 60000);
  if (mins < -1440) return { level: 'stale', pill: `Stale · ${fmtSpan(-mins)} late` };
  if (mins <= 0) return { level: 'late', pill: `${stage === 'pendingAccept' ? 'Reply overdue' : 'Pickup missed'} · ${fmtSpan(-mins)}` };
  if (noTime) return new Date(t).toDateString() === new Date().toDateString() ? { level: 'notime', pill: 'Today, time not given' } : null;
  if (mins <= 60) return { level: 'now', pill: `Pickup in ${fmtSpan(mins)}` };
  if (mins <= 120) return { level: 'near', pill: `Pickup in ${fmtSpan(mins)}` };
  if (mins <= 180) return { level: 'soon', pill: `Pickup in ${fmtSpan(mins)}` };
  return null;
};
// Removable from the transporter's list (server only hides it: hiddenByTransporter, the booking stays on record): declined /
// cancelled, or still waiting on a reply / AWB more than 3 days after its pickup. Live or delivered ones are billing / MIS records.
const STALE_REMOVE_MS = 3 * 24 * 60 * 60 * 1000;
const canRemove = (b: Booking) => {
  const s = stageOf(b);
  return s === 'closed' || ((s === 'pendingAccept' || s === 'awaitingLr') && Date.now() - pickupMs(b) > STALE_REMOVE_MS);
};
// Fixed hex colours on purpose: the website theme recolours amber / yellow / orange-500 classes to its accent (index.css), which
// turned the 3h step purple. Arbitrary values are not remapped.
// Two signals per row (left edge + pill), no row tint: four tinted rows read as one red block and stop meaning anything.
// Only "within the hour" is a solid pill: it is the one a reply can still save.
const URGENCY_LOOK: Record<Urgency['level'], { edge: string; pill: string }> = {
  soon: { edge: 'shadow-[inset_4px_0_0_#f59e0b]', pill: 'bg-[#fef3c7] text-[#92400e] ring-1 ring-[#f59e0b]' },
  near: { edge: 'shadow-[inset_4px_0_0_#f97316]', pill: 'bg-[#ffedd5] text-[#9a3412] ring-1 ring-[#f97316]' },
  now: { edge: 'shadow-[inset_4px_0_0_#dc2626]', pill: 'bg-[#dc2626] text-white' },
  late: { edge: 'shadow-[inset_4px_0_0_#b91c1c]', pill: 'bg-[#fee2e2] text-[#991b1b] ring-1 ring-[#fca5a5] dark:bg-[rgba(220,38,38,0.18)] dark:text-[#fca5a5]' },
  stale: { edge: 'shadow-[inset_4px_0_0_#94a3b8]', pill: 'bg-slate-200 text-slate-700 dark:bg-white/10 dark:text-slate-300' },
  notime: { edge: '', pill: 'bg-slate-100 text-slate-600 dark:bg-white/10 dark:text-slate-300' },
};
// Sort rank for "Most urgent first": within the hour, 2h, 3h, then overdue, then other upcoming, then stale, then no date.
const URGENCY_RANK: Record<Urgency['level'] | 'later' | 'none', number> = { now: 0, near: 1, soon: 2, late: 3, notime: 4, later: 4, stale: 5, none: 6 };

// A read-only field that visibly looks like a disabled form input — filled
// in with what the shipper actually typed when present, or a greyed-out
// "Not provided" placeholder when it's genuinely empty, so it's obvious at
// a glance which parts of this booking have real data and which don't.
const DetailField = ({ label, value }: { label: string; value?: string | number | null }) => {
  const hasValue = value !== undefined && value !== null && String(value).trim() !== '';
  return (
    <div className="space-y-1">
      <label className="text-[10px] font-bold text-slate-400 dark:text-[#6f93b8] uppercase tracking-widest">{label}</label>
      <input
        disabled
        value={hasValue ? String(value) : ''}
        placeholder={hasValue ? undefined : 'Not provided'}
        className={`w-full px-3 py-2 rounded-lg text-sm font-medium border cursor-not-allowed ${
          hasValue ? 'bg-slate-50 dark:bg-[#08141f] border-slate-200 dark:border-[#1d3f5c] text-slate-800 dark:text-white' : 'bg-slate-100 dark:bg-white/5 border-slate-200 dark:border-[#1d3f5c] text-slate-400 dark:text-[#6f93b8] italic'
        }`}
      />
    </div>
  );
};

// Colours by what a document is, so a list can be read at a glance (neutral grey for anything else).
const KIND_TONE: Record<string, string> = {
  lr: 'bg-blue-50 text-blue-700 border-blue-200',
  pod: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  box_slip: 'bg-amber-50 text-amber-800 border-amber-200',
  freight_invoice: 'bg-rose-50 text-rose-700 border-rose-200',
  invoice: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  packing_list: 'bg-teal-50 text-teal-700 border-teal-200',
  eway_bill: 'bg-orange-50 text-orange-800 border-orange-200',
};
const fileSize = (n?: number) => (n ? (n >= 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`) : '');

// Everything on this booking from either side (and anything shared on WhatsApp), as a table: open or download each file.
const BookingFilesModal = ({ booking, onClose, onChanged, readOnly, initialKind, onDetails, onRemove, onDownload, downloading }: { booking: Booking; onClose: () => void; onChanged: () => void; readOnly?: boolean; initialKind?: string; onDetails: () => void; onRemove?: () => void; onDownload: () => void; downloading?: boolean }) => {
  const c = booking.customerID;
  const person = [c?.firstName, c?.lastName].filter(Boolean).join(' ');
  const phone = String(c?.phone ?? '').replace(/\D/g, '');
  // Contact only while the booking is live (same rule the table used): no reaching out over a declined / cancelled one.
  const showContact = !(booking.shipmentStatus === 'cancelled' || booking.transporterAckStatus === 'declined');
  // One button look for every header action (booking side and shipper side), so the two columns mirror each other.
  const hdrBtn = 'inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-sm font-medium text-slate-700 hover:border-purple-300 hover:bg-purple-50 hover:text-purple-700 disabled:opacity-60 dark:border-[#1d3f5c] dark:bg-transparent dark:text-white dark:hover:bg-white/5';
  const hdrLabel = 'text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-[#8fb0cf]';
  // A shipper document sent AGAIN (same kind and file name) replaces the earlier copy; different files of one kind (two invoices on
  // one shipment) are all listed. Same rule as the server's file list (bookingFilesController). Older copies stay stored.
  const all = booking.sharedFiles || [];
  const REPLACEABLE = ['invoice', 'eway_bill', 'packing_list'];
  const files = all.filter((f, i) => !(f.fromSide === 'shipper' && f.kind && REPLACEABLE.includes(f.kind)
    && all.some((g, j) => j !== i && g.fromSide === 'shipper' && g.kind === f.kind && g.filename === f.filename && new Date(g.at).getTime() > new Date(f.at).getTime())));
  // Same "can act" rule as BookingActions: when it shows nothing, the pop-up is one column (no empty right side).
  const canAct = !readOnly && ['pending', 'acknowledged', 'confirmed'].includes(booking.transporterAckStatus) && !['cancelled', 'completed'].includes(booking.shipmentStatus || '') && !booking.podAt;
  // The shipper's invoice / e-way bill numbers (read off their documents) sit under the documents, one tap to copy into the carrier's own system.
  const nums = [['Invoice no.', booking.invoiceNo], ['E-way bill no.', booking.ewayBillNo]].filter(([, v]) => v) as [string, string][];
  const copyNo = async (label: string, v: string) => { try { await navigator.clipboard.writeText(v); toast.success(`${label} copied`); } catch { toast.error('Could not copy: select the number and copy it.'); } };
  const twoCols = canAct && (files.length > 0 || nums.length > 0);
  const iconBtn = 'inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-300 dark:border-[#1d3f5c] bg-white dark:bg-transparent text-slate-600 dark:text-white hover:bg-purple-50 hover:text-purple-700';
  const billsCard = nums.length > 0 ? (
    <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-[#1d3f5c] dark:bg-transparent">
      <p className="border-b border-slate-200 bg-slate-50 px-4 py-2.5 text-xs font-bold uppercase tracking-wider text-slate-600 dark:border-[#1d3f5c] dark:bg-white/5 dark:text-[#8fb0cf]">Bills</p>
      <div className="grid grid-cols-1 divide-y divide-slate-100 sm:grid-cols-2 sm:divide-x sm:divide-y-0 dark:divide-[#1d3f5c]">
        {nums.map(([label, v]) => (
          <div key={label} className="flex items-center justify-between gap-3 px-4 py-3">
            <div className="min-w-0">
              <p className="text-xs text-slate-500 dark:text-[#8fb0cf]">{label}</p>
              <p className="select-all truncate font-mono text-sm font-semibold text-slate-900 dark:text-white" title={v}>{v}</p>
            </div>
            <button type="button" onClick={() => copyNo(label, v)} title={`Copy ${label}`} aria-label={`Copy ${label}`} className={iconBtn}><Copy size={15} /></button>
          </div>
        ))}
      </div>
    </div>
  ) : null;
  return createPortal(
    <div className="fixed inset-0 z-[9999] bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4" onClick={onClose}>
      <div className={`bg-white dark:bg-[#0d2438] w-[94vw] ${twoCols ? 'max-w-6xl' : 'max-w-2xl'} rounded-2xl shadow-2xl max-h-[96vh] overflow-y-auto`} onClick={(e) => e.stopPropagation()}>
        {/* Header: two mirrored columns, each label / title / one line / one row of same-look buttons. Left = the booking and what
            to do with it, right = the shipper and how to reach them. Close sits alone in the corner. */}
        <div className="relative rounded-t-2xl border-b border-slate-200 bg-purple-50 px-5 py-4 pr-14 dark:border-[#1d3f5c] dark:bg-purple-900/20">
          <button onClick={onClose} aria-label="Close" className="absolute right-3 top-3 rounded-lg p-1.5 text-slate-500 hover:bg-white hover:text-slate-800 dark:hover:bg-white/10 dark:hover:text-white"><X size={20} /></button>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 sm:gap-0">
            <div className="min-w-0 space-y-1 sm:pr-5">
              <p className={hdrLabel}>Booking</p>
              <h3 className="truncate text-lg font-bold text-slate-900 dark:text-white">{booking.bookingCode}</h3>
              {booking.reversePickup && <p className="text-sm font-semibold text-amber-600">Reverse pickup: collect from the shipper's customer</p>}
              <p className="truncate text-sm text-slate-600 dark:text-[#8fb0cf]">
                {booking.pickupPincode} → {booking.dropPincode} · {booking.totalBoxes} box{booking.totalBoxes === 1 ? '' : 'es'} · {booking.totalChargeableWeight} kg
              </p>
              <div className="flex flex-wrap gap-2 pt-2">
                <button type="button" onClick={onDetails} className={hdrBtn}><FileText size={14} /> Details</button>
                <button type="button" onClick={onDownload} disabled={downloading} className={hdrBtn}><Download size={14} /> {downloading ? 'Making PDF…' : 'PDF'}</button>
                {onRemove && <button type="button" onClick={onRemove} className={`${hdrBtn} !border-red-200 !text-red-600 hover:!bg-red-50`}><Trash2 size={14} /> Remove</button>}
              </div>
            </div>
            <div className="min-w-0 space-y-1 sm:border-l sm:border-slate-200 sm:pl-5 dark:sm:border-[#1d3f5c]">
              <p className={hdrLabel}>Shipper</p>
              <h3 className="truncate text-lg font-bold text-slate-900 dark:text-white" title={c?.companyName || person}>{c?.companyName || person || 'Shipper'}</h3>
              <p className="truncate text-sm text-slate-600 dark:text-[#8fb0cf]">
                {[person && person !== c?.companyName ? person : '', phone].filter(Boolean).join(' · ') || '—'}
              </p>
              {showContact && (phone || c?.email) && (
                <div className="flex flex-wrap gap-2 pt-2">
                  {phone && <a href={`tel:${phone}`} className={hdrBtn}><Phone size={14} /> Call</a>}
                  {phone && <a href={`https://wa.me/91${phone}`} target="_blank" rel="noopener noreferrer" className={hdrBtn}><WhatsAppIcon size={14} className="text-emerald-600" /> WhatsApp</a>}
                  {c?.email && <a href={`mailto:${c.email}`} title={c.email} className={hdrBtn}><Mail size={14} /> E-mail</a>}
                </div>
              )}
            </div>
          </div>
        </div>
        {/* Two columns (as on the shipper's booking pop-up): the documents on the left, what to do next on the right. One column when
            either side would be empty. */}
        <div className={`grid grid-cols-1 items-start gap-4 p-5 ${twoCols ? 'lg:grid-cols-[3fr_2fr]' : ''}`}>
          {(files.length > 0 || !canAct || nums.length > 0) && (
            <div className="space-y-4">
          {(files.length > 0 || !canAct) && (
            <div className="overflow-hidden rounded-xl border border-slate-200 dark:border-[#1d3f5c]">
              <p className="border-b border-slate-200 bg-slate-50 px-4 py-2.5 text-xs font-bold uppercase tracking-wider text-slate-600 dark:border-[#1d3f5c] dark:bg-white/5 dark:text-[#8fb0cf]">Documents</p>
              {files.length === 0 && <p className="px-4 py-8 text-center text-sm text-slate-500 dark:text-[#8fb0cf]">No files were uploaded for this booking.</p>}
              {/* A table like the shipper's Documents: Type | Document (name, then who / when / size on one quiet line) | actions. */}
              {files.length > 0 && (
                <table className="w-full table-fixed border-collapse text-sm">
                  <colgroup><col className="w-[150px]" /><col /><col className="w-[124px]" /></colgroup>
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-[#1d3f5c]">
                      {['Type', 'Document', ''].map((h, k) => <th key={k} className="px-4 py-2 text-left text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-[#8fb0cf]">{h}</th>)}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-[#1d3f5c]">
                    {files.map((f, i) => (
                      <tr key={i} className="hover:bg-slate-50/60 dark:hover:bg-white/[0.03]">
                        <td className="px-4 py-3 align-middle">
                          {f.kind ? <span className={`inline-flex rounded-full border px-2.5 py-0.5 text-xs font-semibold ${KIND_TONE[f.kind] || 'bg-slate-50 text-slate-600 border-slate-200'}`}>{FILE_KIND[f.kind] || f.kind}</span> : <span className="text-slate-300">—</span>}
                        </td>
                        <td className="px-4 py-3 align-middle">
                          <p className="truncate font-semibold text-slate-900 dark:text-white" title={f.filename}>{f.filename}</p>
                          <p className="mt-0.5 truncate text-xs text-slate-500 dark:text-[#8fb0cf]">
                            {f.fromSide === 'shipper' ? 'Shipper' : 'Your team'} · {new Date(f.at).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}{fileSize(f.size) ? ` · ${fileSize(f.size)}` : ''}
                          </p>
                        </td>
                        <td className="px-4 py-3 align-middle">
                          {f.fileId ? (
                            <div className="flex items-center justify-end gap-1.5">
                              <button type="button" onClick={() => openFile(booking._id, f.fileId!, f.filename)} title="Open" aria-label={`Open ${f.filename}`} className={iconBtn}><Eye size={15} /></button>
                              <button type="button" onClick={() => saveFile(booking._id, f.fileId!, f.filename)} title="Download" aria-label={`Download ${f.filename}`} className={iconBtn}><Download size={15} /></button>
                              {f.fromSide === 'transporter' && !readOnly && booking.shipmentStatus !== 'completed' && (
                                <button type="button" aria-label={`Delete ${f.filename}`} title="Delete this file" onClick={() => deleteFile(booking._id, f.fileId!, f.filename, onChanged)} className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-red-200 text-red-600 hover:bg-red-50"><Trash2 size={15} /></button>
                              )}
                            </div>
                          ) : (
                            <span className="block text-right text-xs text-slate-400">{f.expired ? 'Deleted after 12 months' : 'Only in WhatsApp'}</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          )}
          {billsCard}
            </div>
          )}
          {canAct && (
            <div className="space-y-4">
              {/* Save the LR / AWB number, or send the LR copy, box slip, POD: the shipper is told on every channel. */}
              <div className="rounded-xl border border-purple-200 bg-white p-4 shadow-sm dark:border-[#1d3f5c] dark:bg-transparent">
                <p className="text-base font-semibold text-slate-900 dark:text-white">Next step</p>
                <BookingActions booking={booking} onChanged={onChanged} onDone={onClose} readOnly={readOnly} initialKind={initialKind} />
              </div>
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
};
// Booking detail modal — same fields the shipper's Book Now form collects
// (see freight-compare-frontend's BookNowModal.tsx), rendered read-only so
// the transporter sees exactly what was submitted, including gaps.
const BookingDetailModal = ({ booking, onClose, onChanged, readOnly, pin }: { booking: Booking; onClose: () => void; onChanged: () => void; readOnly?: boolean; pin?: React.CSSProperties }) => {
  const shipperName = [booking.customerID?.firstName, booking.customerID?.lastName].filter(Boolean).join(' ') || booking.customerID?.companyName || 'A shipper';
  const boxes = booking.boxes || [];
  const unit = booking.dimensionUnit || 'cm';

  // Opening a booking reads the shipper's documents (invoice, e-way bill, packing list) and fills the invoice / e-way bill numbers that
  // are still empty; the list is refreshed when something was filled. The server also does this as soon as a document arrives.
  useEffect(() => {
    if (readOnly || (booking.invoiceNo && booking.ewayBillNo)) return;
    axios.post(`${API_BASE_URL}/api/bookings/${booking._id}/portal/detect-details`)
      .then((r) => { if (r.data?.filled?.length) onChanged(); })
      .catch(() => { /* best effort */ });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [booking._id]);

  return createPortal(
    <div
      className="fixed inset-0 z-[9999] bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4"
      style={pin}
      onClick={onClose}
    >
      <div
        className="bg-white dark:bg-[#0d2438] w-[94vw] max-w-6xl rounded-2xl shadow-2xl max-h-[94vh] overflow-y-auto"
        style={pin?.height ? { maxHeight: '100%' } : undefined}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Same light purple header as the Files pop-up and the shipper's booking pop-up. */}
        <div className="relative rounded-t-2xl border-b border-slate-200 bg-purple-50 px-6 py-4 dark:border-[#1d3f5c] dark:bg-purple-900/20">
          <button onClick={onClose} aria-label="Close" className="absolute right-4 top-4 rounded-lg p-1.5 text-slate-500 hover:bg-white hover:text-slate-800 dark:hover:bg-white/10 dark:hover:text-white transition-colors">
            <X size={20} />
          </button>
          <h3 className="text-lg font-bold text-slate-900 dark:text-white">{booking.bookingCode}</h3>
          <p className="mt-0.5 text-sm text-slate-600 dark:text-[#8fb0cf]">Exactly what {shipperName} submitted.</p>
        </div>

        <div className="p-6 grid grid-cols-1 lg:grid-cols-[1fr_360px] gap-6 items-start">
          {/* LEFT: route/schedule/address/value fields */}
          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <DetailField label="Pickup Pincode" value={booking.pickupPincode} />
              <DetailField label="Drop Pincode" value={booking.dropPincode} />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <DetailField label="Pickup Date" value={booking.pickupDate} />
              <DetailField label="Pickup Time" value={booking.pickupTime} />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <CopyableAddress label="Pickup Address" value={booking.pickupAddress} />
              <CopyableAddress label="Drop Address" value={booking.dropAddress} />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {/* Pairs, left | right: invoice no | value, e-way bill no | valid until, who pays | freight. */}
              <DetailField label="Invoice No" value={booking.invoiceNo || null} />
              <DetailField label="Invoice Value (₹)" value={booking.invoiceValue > 0 ? booking.invoiceValue.toLocaleString('en-IN') : null} />
              <DetailField label="E-way Bill No" value={booking.ewayBillNo || null} />
              <DetailField label="E-way Bill Valid Until" value={booking.ewayBillValidUntil ? new Date(`${booking.ewayBillValidUntil}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : null} />
              <DetailField label="Freight Payment" value={booking.paymentTerms ? PAYMENT_TERMS[booking.paymentTerms] : null} />
              <DetailField label="Freight Charge (₹)" value={booking.freightCharge > 0 ? booking.freightCharge.toLocaleString('en-IN') : null} />
            </div>
            {booking.transporterAckStatus === 'declined' && (
              <DetailField label="Decline Reason (from you)" value={booking.transporterDeclineReason} />
            )}
            {(booking.shipmentStatus || booking.lrNumber || booking.transporterAckBy) && (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <DetailField label="Shipment" value={booking.shipmentStatus ? SHIPMENT_LABEL[booking.shipmentStatus] : null} />
                <DetailField label="LR / AWB No." value={booking.lrNumber} />
                <DetailField label="Handled by (WhatsApp)" value={fmtPhone(booking.transporterAckBy)} />
              </div>
            )}
            <BookingActions booking={booking} onChanged={onChanged} readOnly={readOnly} />
            {booking.podIssue?.text && (
              <div className="text-xs text-amber-800 dark:text-amber-200 bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800/40 rounded-lg px-3 py-2">
                <span className="font-bold">Issue reported by the shipper:</span> {booking.podIssue.text}
              </div>
            )}
            {(booking.sharedFiles?.length ?? 0) > 0 && (
              <div className="pt-2 border-t border-slate-100 dark:border-[#1d3f5c]">
                <p className="text-[10px] font-bold text-slate-400 dark:text-[#6f93b8] uppercase tracking-widest mb-1.5">Files</p>
                <ul className="divide-y divide-slate-100 dark:divide-[#1d3f5c] rounded-lg border border-slate-200 dark:border-[#1d3f5c] text-xs">
                  {booking.sharedFiles!.map((f, i) => (
                    <li key={i} className="flex flex-wrap items-center gap-x-2 gap-y-0.5 px-3 py-1.5 text-slate-700 dark:text-[#8fb0cf]">
                      {f.fileId ? (
                        <button type="button" onClick={() => openFile(booking._id, f.fileId!, f.filename)} className="font-semibold text-blue-700 dark:text-blue-300 hover:underline break-all text-left">{f.filename}</button>
                      ) : (
                        <span className="font-semibold text-slate-800 dark:text-white break-all">{f.filename}</span>
                      )}
                      {f.kind && <span className="rounded bg-blue-50 dark:bg-blue-900/20 px-1.5 text-blue-700 dark:text-blue-300">{FILE_KIND[f.kind]}</span>}
                      <span>{f.fromSide === 'shipper' ? 'from the shipper' : 'from your team'}</span>
                      <span className="text-slate-400">· {new Date(f.at).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</span>
                      {f.status === 'failed' && <span className="text-red-600 dark:text-red-400">· not delivered</span>}
                      {!f.fileId && <span className="text-slate-400">· {f.expired ? 'deleted after 12 months' : 'only in WhatsApp'}</span>}
                    </li>
                  ))}
                </ul>
                <p className="mt-1 text-[11px] text-slate-400 dark:text-[#6f93b8]">Click a file to open it. Files over 5 MB stay in your WhatsApp chat with FreightCompare.</p>
              </div>
            )}

            {!(booking.shipmentStatus === 'cancelled' || booking.transporterAckStatus === 'declined') && (
            <div className="pt-2 border-t border-slate-100 dark:border-[#1d3f5c]">
              <p className="text-[10px] font-bold text-slate-400 dark:text-[#6f93b8] uppercase tracking-widest mb-1.5">Shipper's Customer (optional, if notified)</p>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <DetailField label="Name" value={booking.customerContactName} />
                <DetailField label="Phone" value={booking.customerContactPhone} />
                <DetailField label="Email" value={booking.customerContactEmail} />
              </div>
            </div>
            )}
          </div>

          {/* RIGHT: packing list — same slot BookNowModal.tsx uses for it */}
          <div className="lg:border-l lg:border-slate-200 lg:pl-6">
            <p className="text-[10px] font-bold text-slate-400 dark:text-[#6f93b8] uppercase tracking-widest mb-1.5">Packing List</p>
            {boxes.length > 0 ? (
              <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-[#1d3f5c]">
                <table className="w-full text-xs border-collapse">
                  <thead>
                    <tr className="text-slate-500 dark:text-[#8fb0cf] uppercase text-[10px] bg-slate-100 dark:bg-white/5">
                      <th className="text-left py-1.5 px-2 border border-slate-200 dark:border-[#1d3f5c]">Box no</th>
                      <th className="text-left py-1.5 px-2 border border-slate-200 dark:border-[#1d3f5c]">Qty</th>
                      <th className="text-left py-1.5 px-2 border border-slate-200 dark:border-[#1d3f5c]">Desc</th>
                      <th className="text-center py-1.5 px-2 border border-slate-200 dark:border-[#1d3f5c]">L ({unit})</th>
                      <th className="text-center py-1.5 px-2 border border-slate-200 dark:border-[#1d3f5c]">W ({unit})</th>
                      <th className="text-center py-1.5 px-2 border border-slate-200 dark:border-[#1d3f5c]">H ({unit})</th>
                      <th className="text-center py-1.5 px-2 border border-slate-200 dark:border-[#1d3f5c]">Wt (kg)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {boxes.map((b, i) => (
                      <tr key={i} className="bg-white dark:bg-[#0d2438]">
                        <td className="py-1.5 px-2 text-left text-slate-700 dark:text-[#8fb0cf] border border-slate-200 dark:border-[#1d3f5c]">{b.boxNo || '-'}</td>
                        <td className="py-1.5 px-2 text-center font-semibold text-slate-700 dark:text-[#8fb0cf] border border-slate-200 dark:border-[#1d3f5c]">{b.count ?? '-'}</td>
                        <td className="py-1.5 px-2 text-left text-slate-700 dark:text-[#8fb0cf] border border-slate-200 dark:border-[#1d3f5c]">{b.description || '-'}</td>
                        <td className="py-1.5 px-2 text-center text-slate-700 dark:text-[#8fb0cf] border border-slate-200 dark:border-[#1d3f5c]">{b.length || '-'}</td>
                        <td className="py-1.5 px-2 text-center text-slate-700 dark:text-[#8fb0cf] border border-slate-200 dark:border-[#1d3f5c]">{b.width || '-'}</td>
                        <td className="py-1.5 px-2 text-center text-slate-700 dark:text-[#8fb0cf] border border-slate-200 dark:border-[#1d3f5c]">{b.height || '-'}</td>
                        <td className="py-1.5 px-2 text-center text-slate-700 dark:text-[#8fb0cf] border border-slate-200 dark:border-[#1d3f5c]">{b.weight ?? '-'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="text-sm text-slate-400 dark:text-[#6f93b8] italic bg-slate-100 dark:bg-white/5 border border-slate-200 dark:border-[#1d3f5c] rounded-lg px-3 py-2">Not provided</p>
            )}
            <p className="text-xs text-slate-500 dark:text-[#8fb0cf] mt-2">
              Total: {booking.totalBoxes} box{booking.totalBoxes === 1 ? '' : 'es'} · {booking.totalChargeableWeight} kg chargeable
            </p>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
};

// Decline reason picker — small, fixed set of reasons rather than free text
// (see DECLINE_REASONS comment). "Skip" still declines, just without a
// reason recorded, so this is never a blocker on the actual action.
const DeclineReasonModal = ({
  onPick,
  onSkip,
  onClose,
  pin,
  count = 1,
}: {
  onPick: (reason: string) => void;
  onSkip: () => void;
  onClose: () => void;
  pin?: React.CSSProperties;
  count?: number;
}) => createPortal(
  <div className="fixed inset-0 z-[9999] bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4" style={pin} onClick={onClose}>
    <div className="bg-white dark:bg-[#0d2438] w-full max-w-sm rounded-2xl shadow-2xl p-6" onClick={(e) => e.stopPropagation()}>
      <h3 className="text-base font-bold text-slate-900 dark:text-white mb-1">{count > 1 ? `Why decline these ${count} bookings?` : 'Why decline this booking?'}</h3>
      <p className="text-xs text-slate-500 dark:text-[#8fb0cf] mb-4">Optional, but it helps the shipper understand what happened.</p>
      <div className="space-y-2">
        {DECLINE_REASONS.map((reason) => (
          <button
            key={reason}
            onClick={() => onPick(reason)}
            className="w-full text-left px-3.5 py-2.5 text-sm font-semibold text-slate-700 dark:text-[#8fb0cf] bg-slate-50 dark:bg-[#08141f] border border-slate-200 dark:border-[#1d3f5c] rounded-xl hover:bg-slate-100 dark:hover:bg-white/10 hover:border-slate-300 transition-colors"
          >
            {reason}
          </button>
        ))}
      </div>
      <button
        onClick={onSkip}
        className="w-full mt-3 px-3.5 py-2 text-xs font-semibold text-slate-400 dark:text-[#6f93b8] hover:text-slate-600 transition-colors"
      >
        Skip — decline without a reason
      </button>
    </div>
  </div>,
  document.body
);

// "Actions" dropdown for a table row. Opens on hover (and on click, for touch). Rendered in a portal with fixed
// coordinates so the table's horizontal-scroll wrapper cannot clip it.
type MenuItem = { label: string; icon: React.ReactNode; onClick: () => void; tone?: 'primary' | 'danger'; disabled?: boolean };
// `iconOnly`: a narrow "⋯" trigger, for rows where the main actions are already buttons beside it.
const ActionsMenu = ({ items, iconOnly = false }: { items: MenuItem[]; iconOnly?: boolean }) => {
  const [pos, setPos] = useState<{ top: number; right: number } | null>(null);
  const btnRef = useRef<HTMLButtonElement>(null);
  const timer = useRef<number | undefined>(undefined);
  const open = () => {
    window.clearTimeout(timer.current);
    const r = btnRef.current?.getBoundingClientRect();
    if (r) setPos({ top: r.bottom + 4, right: Math.max(8, window.innerWidth - r.right) });
  };
  const closeSoon = () => { timer.current = window.setTimeout(() => setPos(null), 160); };
  useEffect(() => {
    if (!pos) return undefined;
    const close = () => setPos(null);
    window.addEventListener('scroll', close, true);
    window.addEventListener('resize', close);
    return () => { window.removeEventListener('scroll', close, true); window.removeEventListener('resize', close); };
  }, [pos]);
  if (items.length === 0) return null;
  // Only one thing left to do (e.g. a finished booking): a plain button for it, no dropdown.
  if (items.length === 1) {
    const it = items[0];
    return (
      <button type="button" disabled={it.disabled} onClick={it.onClick} className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-[#1d3f5c] dark:bg-transparent dark:text-white dark:hover:bg-white/5 whitespace-nowrap">
        {it.icon} {it.label === 'Booking details' ? 'Details' : it.label}
      </button>
    );
  }
  return (
    <>
      <button
        ref={btnRef}
        type="button"
        onMouseEnter={open}
        onMouseLeave={closeSoon}
        onClick={() => (pos ? setPos(null) : open())}
        className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 dark:border-[#1d3f5c] dark:bg-transparent dark:text-white dark:hover:bg-white/5 whitespace-nowrap"
      >
        {iconOnly ? <MoreHorizontal size={14} aria-label="More actions" /> : <>Actions <ChevronDown size={12} className={`transition-transform ${pos ? 'rotate-180' : ''}`} /></>}
      </button>
      {pos && createPortal(
        <div
          style={{ position: 'fixed', top: pos.top, right: pos.right }}
          onMouseEnter={() => window.clearTimeout(timer.current)}
          onMouseLeave={closeSoon}
          className="z-[9998] min-w-[180px] rounded-lg border border-slate-200 bg-white p-1 shadow-xl dark:border-[#1d3f5c] dark:bg-[#0d2438]"
        >
          {items.map((it) => (
            <button
              key={it.label}
              type="button"
              disabled={it.disabled}
              onClick={() => { setPos(null); it.onClick(); }}
              className={`flex w-full items-center gap-2 rounded-md px-3 py-2 text-left text-xs font-semibold disabled:opacity-50 ${
                it.tone === 'danger' ? 'text-red-600 hover:bg-red-50 dark:hover:bg-red-900/20'
                : it.tone === 'primary' ? 'text-blue-700 hover:bg-blue-50 dark:text-blue-300 dark:hover:bg-white/5'
                : 'text-slate-700 hover:bg-slate-50 dark:text-white dark:hover:bg-white/5'}`}
            >
              {it.icon} {it.label}
            </button>
          ))}
        </div>,
        document.body,
      )}
    </>
  );
};

// Where a booking stands (same rules as the server's dashboard, services/lineDashboard.js), so the aggregator's list can be sorted by
// what each booking needs next instead of a single "Upcoming / History" split (an accepted booking used to vanish into History).
type Stage = 'pendingAccept' | 'awaitingLr' | 'inTransit' | 'awaitingPod' | 'done' | 'closed';
const stageOf = (b: Booking): Stage => {
  if (b.transporterAckStatus === 'declined' || b.shipmentStatus === 'cancelled') return 'closed';
  if (b.podAt || b.shipmentStatus === 'completed') return 'done';
  if (b.shipmentStatus === 'delivered') return 'awaitingPod';
  if (b.shipmentStatus === 'picked_up' || b.lrNumber) return 'inTransit';
  if (b.transporterAckStatus === 'confirmed') return 'awaitingLr';
  return 'pendingAccept';
};
const STAGE_TABS: { key: Stage; label: string; action: boolean; hint: string }[] = [
  { key: 'pendingAccept', label: 'Needs reply', action: true, hint: 'Nobody has answered yet: confirm or decline.' },
  { key: 'awaitingLr', label: 'Needs LR / AWB', action: true, hint: 'Accepted: add the LR / AWB number when the courier picks it up.' },
  { key: 'inTransit', label: 'In transit', action: false, hint: 'Picked up and on the way.' },
  { key: 'awaitingPod', label: 'Needs POD', action: true, hint: 'Delivered: send the proof of delivery (POD).' },
  { key: 'closed', label: 'Declined / cancelled', action: false, hint: 'Declined by the courier or cancelled by the shipper.' },
];

// KPI cards: one neutral look for every stage (no colour per stage); the chosen card is the only purple one, and the count is
// amber only where bookings wait on you. Hex amber on purpose (the website theme remaps amber classes, see URGENCY_LOOK).
const KPI_ICON: Record<Stage | 'all', typeof Hourglass> = {
  pendingAccept: Hourglass, awaitingLr: ScanLine, inTransit: Truck, awaitingPod: PackageCheck, done: CheckCircle2, closed: XCircle, all: Layers,
};

// One status per booking: the latest thing that happened (not the reply status and the shipment status side by side).
const STATUS_LABEL: Record<Stage, (b: Booking) => string> = {
  pendingAccept: (b) => (b.transporterAckStatus === 'acknowledged' ? 'Acknowledged' : 'Awaiting reply'),
  awaitingLr: () => 'Confirmed',
  inTransit: () => 'In transit',
  awaitingPod: () => 'Delivered · POD pending',
  done: () => 'Delivered · POD ✓',
  closed: (b) => (b.shipmentStatus === 'cancelled' ? 'Cancelled by shipper' : b.ackExpired ? 'Closed · no reply in 24 h' : 'Declined'),
};
const STATUS_TONE: Record<Stage, string> = {
  pendingAccept: 'bg-amber-50 text-amber-800 dark:bg-amber-900/20 dark:text-amber-200',
  awaitingLr: 'bg-blue-50 text-blue-700 dark:bg-blue-900/20 dark:text-blue-300',
  inTransit: 'bg-blue-50 text-blue-700 dark:bg-blue-900/20 dark:text-blue-300',
  awaitingPod: 'bg-amber-50 text-amber-800 dark:bg-amber-900/20 dark:text-amber-200',
  done: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-900/20 dark:text-emerald-300',
  closed: 'bg-slate-100 text-slate-600 dark:bg-white/10 dark:text-slate-300',
};

// customers.phone comes back as a number: digits only, for display and tel: links.
const digitsOnly = (p?: string | number) => String(p ?? '').replace(/\D/g, '');
// Time as "4:58 PM".
// Pickup day relative to today: "Today", "Tomorrow", "Yesterday", else "29 Nov" (year only when it is not this year).
// A bare YYYY-MM-DD is read as a local date (new Date('2026-11-30') is UTC midnight, a different day west of UTC).
const fmtPickupDay = (raw: string) => {
  const d = /^\d{4}-\d{2}-\d{2}$/.test(raw) ? new Date(`${raw}T00:00:00`) : new Date(raw);
  if (!Number.isFinite(d.getTime())) return raw;
  const day = new Date(d); day.setHours(0, 0, 0, 0);
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const diff = Math.round((day.getTime() - today.getTime()) / 86400000);
  if (diff === 0) return 'Today';
  if (diff === 1) return 'Tomorrow';
  if (diff === -1) return 'Yesterday';
  return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', ...(d.getFullYear() !== today.getFullYear() ? { year: 'numeric' } : {}) });
};
const fmtClock = (hhmm?: string) => {
  const m = /^(\d{1,2}):(\d{2})/.exec(hhmm || '');
  if (!m) return hhmm || '';
  const h = Number(m[1]);
  return `${h % 12 || 12}:${m[2]} ${h < 12 ? 'AM' : 'PM'}`;
};

// AWB -> the courier's own tracking page (same lookup as the Track page). The tab opens before the lookup so it is not popup-blocked.
const trackAwb = async (awb: string, lineId?: string) => {
  const w = window.open('', '_blank');
  if (w) w.opener = null;
  try {
    const q = new URLSearchParams({ awb, ...(lineId ? { line: lineId } : {}) });
    const r = await axios.get(`${API_BASE_URL}/api/transporter/lines/track?${q}`);
    if (r.data?.mode === 'home') {
      try { await navigator.clipboard.writeText(awb); toast.success(`${awb} copied: paste it on the courier's page.`); } catch { /* no clipboard */ }
    }
    if (r.data?.url && w) w.location.href = r.data.url;
    else { w?.close(); toast.error('No tracking page is set for this courier.'); }
  } catch (err: any) {
    w?.close();
    toast.error(err?.response?.data?.message || 'Could not open tracking.');
  }
};

// `linesMode`: an aggregator organisation's bookings screen (on Courier lines): every courier's bookings in one list, with the same
// Confirm / Decline / Send LR / box slip / POD / files actions a transporter has. Each action is sent for that booking's courier.
const BookingsPage: React.FC<{ linesMode?: boolean }> = ({ linesMode = false }) => {
  const { user, isAuthenticated } = useAuth();
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [actingOn, setActingOn] = useState<string | null>(null);
  const [viewingBooking, setViewingBooking] = useState<Booking | null>(null);
  const [filesId, setFilesId] = useState<string | null>(null);
  const [filesKind, setFilesKind] = useState<string | undefined>(undefined);
  const openFiles = (id: string, kind?: string) => { setFilesKind(kind); setFilesId(id); };
  const filesBooking = bookings.find((x) => x._id === filesId) || null; // from the live list, so a file just sent shows at once
  const readOnlyLogin = !!user?.isLine && user?.role !== 'employee';
  // One booking (row Decline) or several (bulk Decline): one reason applies to all of them.
  const [declining, setDeclining] = useState<Booking[] | null>(null);
  // Bookings ticked for one combined PDF (checkbox column). Ids, so a refresh of the list keeps the selection.
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [pdfBusy, setPdfBusy] = useState(false);
  const toggleSelected = (ids: string[], on: boolean) => setSelected((cur) => { const next = new Set(cur); ids.forEach((id) => (on ? next.add(id) : next.delete(id))); return next; });
  const downloadPdf = async (ids: string[]) => {
    if (!user?._id || !ids.length || pdfBusy) return;
    setPdfBusy(true);
    const ok = await downloadBookingsPdf(user._id, ids);
    setPdfBusy(false);
    if (ok && ids.length > 1) setSelected(new Set());
  };

  // Tracks booking ids already seen this page session — anything that shows
  // up in a LATER poll and wasn't here on the first load gets a toast. Ref,
  // not state: it's bookkeeping for the effect below, not something that
  // should trigger a re-render on its own.
  const knownIdsRef = useRef<Set<string> | null>(null);

  // /dashboard?booking=<id> (from the header bell or the notifications page) opens that booking.
  const [searchParams, setSearchParams] = useSearchParams();
  const wantedId = searchParams.get('booking');

  const fetchBookings = useCallback(async (silent = false) => {
    if (!user?._id) return;
    if (!silent) setLoading(true);
    setError(null);
    try {
      const res = await axios.get<{ success: boolean; data: Booking[] }>(
        linesMode ? `${API_BASE_URL}/api/transporter/lines/bookings` : `${API_BASE_URL}/api/bookings/transporter/${user._id}`
      );
      const fresh = res.data.data;

      if (knownIdsRef.current === null) {
        // First load this session — nothing to compare against, just record it.
        knownIdsRef.current = new Set(fresh.map((b) => b._id));
      } else {
        const newlyArrived = fresh.filter((b) => !knownIdsRef.current!.has(b._id));
        knownIdsRef.current = new Set(fresh.map((b) => b._id));
        for (const b of newlyArrived) {
          const shipperName = [b.customerID?.firstName, b.customerID?.lastName].filter(Boolean).join(' ') || b.customerID?.companyName || 'A shipper';
          toast.success(`New booking from ${shipperName} — ${b.pickupPincode} → ${b.dropPincode}`, { icon: '📦', duration: 6000 });
        }
      }

      setBookings(fresh);
    } catch (err) {
      console.error('Failed to fetch bookings:', err);
      if (!silent) setError('Failed to fetch bookings.');
    } finally {
      if (!silent) setLoading(false);
    }
  }, [user?._id, linesMode]);

  // The open booking follows the latest data: after saving an AWB the card shows it at once.
  useEffect(() => {
    setViewingBooking((cur) => (cur ? bookings.find((b) => b._id === cur._id) || cur : cur));
  }, [bookings]);

  useEffect(() => {
    if (!isAuthenticated) return;
    fetchBookings();
    const id = setInterval(() => fetchBookings(true), POLL_INTERVAL_MS);
    // Browsers slow timers in a background tab, so coming back to the tab fetches at once (replaces the manual Refresh button).
    const onShow = () => {
      if (document.visibilityState !== 'visible') return;
      fetchBookings(true);
      if (!linesMode) window.dispatchEvent(new Event(PUBLIC_STATUS_REFRESH_EVENT));
    };
    document.addEventListener('visibilitychange', onShow);
    return () => { clearInterval(id); document.removeEventListener('visibilitychange', onShow); };
  }, [isAuthenticated, fetchBookings, linesMode]);

  // Business and owner-operator alike: no rates yet → every "rates" entry point goes to first-time setup.
  const { needsSetup, isAggregator, setupPath } = useRateSetup();
  const publicEligible = !!usePublicStatus().status?.eligible;
  const ratesLink = needsSetup ? setupPath : '/profile/rates';

  // Without this the embedding parent iframe never learns this page grew
  // (e.g. a modal opening), so it stays sized for the plain list and the
  // modal renders partly off the visible page instead of centered in view
  // — same fix every other page here already has.
  useReportIframeHeight([bookings.length, viewingBooking, filesBooking, declining, loading, error, needsSetup]);

  // Without this, the two modals below — centered via `fixed inset-0` — center
  // themselves against this iframe's full auto-grown content height instead of
  // the physically visible screen, which is what made "View Details" open a
  // popup the user had to scroll far down to actually see.
  const { kycDone, openKyc } = useKyc();
  // Bookings shows KYC in its own Finish-setup card, so the gate's strip stays hidden here (not in the aggregator's lines view).
  useClaimKycBanner(!linesMode);
  const needsRates = needsSetup && !publicEligible;
  const modalPin = useModalIframePin(!!viewingBooking || !!filesBooking || !!declining);

  const setAckStatus = async (bookingId: string, status: 'acknowledged' | 'confirmed' | 'declined', reason?: string) => {
    if (!user?._id) return;
    // Accepting needs KYC (the page itself no longer waits for it): open the KYC card instead.
    if (status === 'confirmed' && !kycDone) { toast('Finish your KYC to accept bookings.', { icon: '🪪' }); openKyc(); return; }
    setActingOn(bookingId);
    try {
      // expectedStatus: what this screen was showing. If a teammate already decided on WhatsApp, the server says 409
      // instead of silently overriding them.
      const shown = bookings.find((b) => b._id === bookingId)?.transporterAckStatus;
      await axios.patch(`${API_BASE_URL}/api/bookings/${bookingId}/ack`, {
        transporterId: linesMode ? bookings.find((b) => b._id === bookingId)?.lineId : user._id,
        status,
        ...(shown ? { expectedStatus: shown } : {}),
        ...(reason ? { reason } : {}),
      });
      setBookings((prev) => prev.map((b) => (
        b._id === bookingId ? { ...b, transporterAckStatus: status, transporterAckBy: '', ...(reason ? { transporterDeclineReason: reason } : {}) } : b
      )));
    } catch (err: any) {
      if (err?.response?.status === 409) {
        toast(err.response.data?.message || 'This booking changed in the meantime.', { icon: 'ℹ️', duration: 6000 });
        fetchBookings(true);
        return;
      }
      console.error('Failed to update booking status:', err);
      toast.error('Could not update this booking — please try again.');
    } finally {
      setActingOn(null);
    }
  };

  // In transit -> delivered in one click (the same step as "Mark delivered" in the booking pop-up; the shipper is told). Next: the POD.
  const markDeliveredRow = async (b: Booking) => {
    if (!window.confirm(`Mark booking ${b.bookingCode} as delivered? The shipper will be told.`)) return;
    setActingOn(b._id);
    try {
      await axios.post(`${API_BASE_URL}/api/bookings/${b._id}/portal/delivered`);
      toast.success('Marked delivered.');
      fetchBookings(true);
    } catch (e: any) {
      toast.error(e?.response?.data?.message || 'Could not mark it delivered. Please try again.');
    } finally { setActingOn(null); }
  };

  // "Delete for me": gone from this list only (the shipper still has it).
  const removeForMe = async (b: Booking) => {
    if (!window.confirm(`Remove booking ${b.bookingCode} from your list? It stays in FreightCompare's records, and the shipper still sees it.`)) return;
    try {
      await axios.delete(`${API_BASE_URL}/api/bookings/${b._id}/portal`);
      setBookings((prev) => prev.filter((x) => x._id !== b._id));
    } catch { toast.error('Could not remove it right now — please try again.'); }
  };

  const handleDeclineClick = (booking: Booking) => setDeclining([booking]);
  // One at a time: each goes through the same /ack call (and its "a teammate already answered" 409 check) as a single click.
  const confirmDecline = async (reason?: string) => {
    if (!declining) return;
    const list = declining;
    setDeclining(null);
    for (const b of list) await setAckStatus(b._id, 'declined', reason);
    if (list.length > 1) setSelected(new Set());
  };
  // Bulk reply from the selection bar: only ticked bookings still waiting on a reply.
  const awaitingReply = (b: Booking) => stageOf(b) === 'pendingAccept';
  const confirmMany = async (list: Booking[]) => {
    if (!kycDone) { toast('Finish your KYC to accept bookings.', { icon: '🪪' }); openKyc(); return; }
    if (!window.confirm(`Confirm ${list.length} booking${list.length === 1 ? '' : 's'}? Each shipper is told you accepted.`)) return;
    for (const b of list) await setAckStatus(b._id, 'confirmed');
    setSelected(new Set());
  };

  // Order picker next to the search box, same as the shipper's Bookings page.
  // 'pickup' (default, "Most urgent first"): on Needs reply / Needs AWB, by the same urgency the Status pill shows (URGENCY_RANK):
  // pickups within 1h / 2h / 3h, then overdue (most recently late first: still savable), then later pickups (soonest first), then
  // stale, then no date. Other tabs have no pickup deadline and fall back to newest first.
  const [sort, setSort] = useState<'pickup' | 'latest' | 'oldest'>('pickup');
  const byCreatedDesc = (a: Booking, b: Booking) => (new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()) * (sort === 'oldest' ? -1 : 1);
  const byPickupDue = (a: Booking, b: Booking) => {
    const rank = (x: Booking) => {
      const t = pickupMs(x);
      return Number.isFinite(t) ? URGENCY_RANK[urgencyOf(x, stageOf(x))?.level ?? 'later'] : URGENCY_RANK.none;
    };
    const ra = rank(a), rb = rank(b);
    if (ra !== rb) return ra - rb;
    if (ra === URGENCY_RANK.none) return byCreatedDesc(a, b);
    const ta = pickupMs(a), tb = pickupMs(b);
    return ra === URGENCY_RANK.late || ra === URGENCY_RANK.stale ? tb - ta : ta - tb;
  };
  // One tab per stage (what each booking needs next), opening on the first stage that has something to do. An accepted booking
  // stays visible (Needs AWB / In transit / Needs POD) instead of vanishing into a "History" tab.
  const [stageTab, setStageTab] = useState<Stage | 'all' | null>(null);
  // One search box: booking ID, LR / AWB, shipper name or company, pincode, invoice no., phone, e-mail.
  const [query, setQuery] = useState('');
  // Organisation view: show one courier's bookings (lineId; '' = every courier).
  const [courier, setCourier] = useState(() => searchParams.get('courier') || ''); // Courier lines links here with ?courier=<lineId>
  const couriers = useMemo(() => {
    const m = new Map<string, string>();
    for (const b of bookings) if (b.lineId) m.set(b.lineId, (b.line || '').replace(/\s*\([^)]*\)\s*$/, '') || b.line || 'Courier');
    return [...m.entries()].sort((a, b) => a[1].localeCompare(b[1]));
  }, [bookings]);
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const scoped = courier ? bookings.filter((b) => b.lineId === courier) : bookings;
    if (!q) return scoped;
    const qDigits = q.replace(/\D/g, '');
    return scoped.filter((b) => {
      const c = b.customerID;
      const text = [b.bookingCode, b.lrNumber, c?.firstName, c?.lastName, c?.companyName, c?.email, b.line, b.pickupPincode, b.dropPincode, b.invoiceNo].filter(Boolean).join(' ').toLowerCase();
      return text.includes(q) || (qDigits.length >= 4 && String(c?.phone ?? '').replace(/\D/g, '').includes(qDigits));
    });
  }, [bookings, query, courier]);
  const byStage = useMemo(() => {
    const m: Record<string, Booking[]> = {};
    for (const b of filtered) (m[stageOf(b)] ||= []).push(b);
    for (const k of Object.keys(m)) m[k].sort(sort === 'pickup' && (k === 'pendingAccept' || k === 'awaitingLr') ? byPickupDue : byCreatedDesc);
    return m;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filtered, sort]);
  useEffect(() => {
    if (stageTab !== null || bookings.length === 0) return;
    setStageTab((['pendingAccept', 'awaitingLr', 'awaitingPod', 'inTransit'] as Stage[]).find((k) => byStage[k]?.length) || 'all');
  }, [stageTab, bookings.length, byStage]);
  useEffect(() => {
    if (!wantedId || bookings.length === 0) return;
    const hit = bookings.find((x) => x._id === wantedId);
    if (hit) {
      const st = stageOf(hit);
      setStageTab(st === 'done' ? 'all' : st); // delivered with POD has no tab of its own: it is in All
      setViewingBooking(hit);
    } else {
      toast('That booking is no longer in your list.', { icon: 'ℹ️' });
    }
    setSearchParams({}, { replace: true });
  }, [wantedId, bookings, setSearchParams]);

  // Count of pending bookings still inside the "New" window — drives the
  // notification dot next to the Upcoming tab so a new arrival is visible
  // without needing to catch the (also still-firing) toast in time.
  const newCount = useMemo(
    () => bookings.filter((b) => b.transporterAckStatus === 'pending' && b.shipmentStatus !== 'cancelled' && (Date.now() - new Date(b.createdAt).getTime()) < NEW_BADGE_WINDOW_MS).length,
    [bookings]
  );

  if (!isAuthenticated) {
    return (
      <div className="flex items-center justify-center h-screen bg-slate-50 dark:bg-[#08141f]">
        <p className="text-lg font-semibold text-red-600 dark:text-red-400">Please log in to view bookings.</p>
      </div>
    );
  }

  return (
    <div>
      {/* Bottom space (also in linesMode): the Actions menu opens downwards, and the page the portal is embedded in sizes to this
          content, so without it the menu is cut off by the footer. */}
      {/* Same frame and heading as the aggregator's page (AggregatorDashboardPage); linesMode gets both from that page. */}
      <div className={linesMode ? 'w-full pb-48' : 'mx-auto max-w-7xl space-y-4 p-4 pb-48 sm:p-6 sm:pb-48'}>
        {!linesMode && <h1 className="text-xl font-extrabold leading-8 text-slate-900 dark:text-white">Bookings</h1>}

        {/* Quiet one-line card in the page's own look (white card, amber dot), not the loud blue banner. */}
        {!linesMode && <GoPublicCard strip />}
        {!linesMode && isAggregator && <div className="mb-5"><AggregatorBanner /></div>}
        {/* One "Finish setup" card for everything a new carrier still owes: rates and KYC, each one row, one button. */}
        {!linesMode && (needsRates || !kycDone) && (
          <div className="rounded-2xl border border-indigo-200 bg-indigo-50/60 dark:border-indigo-900/40 dark:bg-indigo-900/20">
            <p className="px-4 pt-3 text-sm font-bold text-slate-800 dark:text-white">Finish setup to get bookings</p>
            <ul className="divide-y divide-indigo-100 dark:divide-indigo-900/40">
              {needsRates && (
                <li className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5">
                  <p className="min-w-0 text-sm text-slate-700 dark:text-[#cfe0f0]"><b>Add your rates</b> <span className="text-slate-500 dark:text-[#8fb0cf]">· shippers can't see or book you until they're set.</span></p>
                  <Link to={setupPath} className="inline-flex flex-none items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700">
                    Add rates <ArrowRight size={14} />
                  </Link>
                </li>
              )}
              {!kycDone && (
                <li className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5">
                  <p className="min-w-0 text-sm text-slate-700 dark:text-[#cfe0f0]"><b>Finish KYC</b> <span className="text-slate-500 dark:text-[#8fb0cf]">· Aadhaar or PAN, a live selfie and a few photos. Needed to accept bookings.</span></p>
                  <button type="button" onClick={openKyc} className={`inline-flex flex-none items-center gap-1.5 rounded-lg px-4 py-2 text-sm font-semibold ${needsRates ? 'border border-indigo-200 bg-white text-indigo-700 hover:bg-indigo-50' : 'bg-indigo-600 text-white hover:bg-indigo-700'}`}>
                    Start KYC
                  </button>
                </li>
              )}
            </ul>
          </div>
        )}

        <div className="min-w-0">
        {loading && bookings.length === 0 ? (
          <div className="flex items-center justify-center py-20">
            <RefreshCw size={24} className="animate-spin text-blue-500 mr-3" />
            <p className="text-slate-500 dark:text-[#8fb0cf] text-sm font-medium">Loading bookings…</p>
          </div>
        ) : error ? (
          <div className="p-5 text-center bg-red-50 dark:bg-red-900/20 border border-red-100 dark:border-red-800/40 rounded-2xl max-w-md mx-auto">
            <p className="text-red-700 dark:text-red-300 font-medium">{error}</p>
            <button
              onClick={() => fetchBookings()}
              className="mt-4 px-4 py-2 font-semibold text-white bg-red-600 rounded-xl hover:bg-red-700 transition-colors"
            >
              Try Again
            </button>
          </div>
        ) : bookings.length === 0 ? (
          <div className="text-center py-10 px-4 border-2 border-dashed border-slate-200 dark:border-[#1d3f5c] rounded-2xl bg-white dark:bg-[#0d2438]">
            <div className="w-12 h-12 rounded-xl bg-blue-50 dark:bg-blue-900/20 text-blue-600 dark:text-blue-400 flex items-center justify-center mx-auto mb-3">
              <Bell size={20} />
            </div>
            <p className="text-slate-700 dark:text-[#8fb0cf] font-semibold">No bookings yet</p>
            <p className="text-sm text-slate-400 dark:text-[#6f93b8] mt-1 max-w-sm mx-auto">
              {linesMode ? 'When a shipper books one of your couriers, it shows up here and you can confirm it, decline it and send the AWB.' : 'When a shipper books you directly, it will show up here. Keep your rates up to date so shippers can find and book you.'}
            </p>
            {!linesMode && !needsSetup && (
              <Link to={ratesLink} className="inline-flex items-center gap-1.5 mt-4 px-4 py-2 text-sm font-semibold text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-900/20 border border-blue-100 dark:border-blue-800/40 rounded-xl hover:bg-blue-100 transition-colors">
                Review my lane rates <ArrowRight size={14} />
              </Link>
            )}
          </div>
        ) : (() => {
            // ERP-style register: one row per booking, one column per value, gridlines on every cell.
            // linesMode (the aggregator's all-couriers list) is tighter so it fits the page without a sideways scrollbar.
            const pad = linesMode ? 'px-2' : 'px-3';
            // Header: quiet (sentence case, muted grey, 12px semibold) so the rows are read first. Cells: 13px.
            // Alignment is set per column (thR for numbers), never two text-* classes on one cell.
            const thBase = `border-b border-slate-200 dark:border-[#1d3f5c] bg-slate-50 dark:bg-[#0b1d2e] ${pad} py-3 text-xs font-semibold text-slate-500 dark:text-[#8fb0cf] whitespace-nowrap`;
            const th = `${thBase} text-left`;
            const thR = `${thBase} text-right`;
            const td = `border-b border-slate-100 dark:border-[#1d3f5c] ${pad} py-3 align-top text-[13px] text-slate-700 dark:text-[#c9dbec]`;
            const renderRow = (b: Booking, showLr: boolean) => {
              const shipperName = [b.customerID?.firstName, b.customerID?.lastName].filter(Boolean).join(' ') || b.customerID?.companyName || 'A shipper';
              const isCancelled = b.shipmentStatus === 'cancelled';
              const isPending = b.transporterAckStatus === 'pending' && !isCancelled;
              const isAckedOnly = b.transporterAckStatus === 'acknowledged' && !isCancelled;
              const isNew = isPending && (Date.now() - new Date(b.createdAt).getTime()) < NEW_BADGE_WINDOW_MS;
              const stage = stageOf(b);
              const urgency = urgencyOf(b, stage);
              const look = urgency ? URGENCY_LOOK[urgency.level] : null;
              return (
                <tr key={b._id} onClick={() => openFiles(b._id)} className={`cursor-pointer transition-colors hover:bg-purple-50/60 dark:hover:bg-purple-900/10 ${selected.has(b._id) ? 'bg-purple-50/40 dark:bg-purple-900/10' : 'bg-white dark:bg-[#0d2438]'}`}>
                  {/* Tick for the combined PDF; the cell swallows the click so ticking never opens the booking. Coloured left edge = pickup urgency. */}
                  <td className={`${td} w-8 !pr-0 ${look?.edge || ''}`} onClick={(e) => e.stopPropagation()}>
                    <input type="checkbox" aria-label={`Select ${b.bookingCode}`} checked={selected.has(b._id)} onChange={(e) => toggleSelected([b._id], e.target.checked)} className="h-4 w-4 cursor-pointer rounded border-slate-300 accent-purple-600" />
                  </td>
                  <td className={`${td} whitespace-nowrap font-bold text-slate-900 dark:text-white`}>{b.bookingCode}{b.reversePickup && <span className="block text-xs font-semibold text-amber-600">Reverse pickup</span>}</td>
                  {/* Line names are "<courier> (<your org>)": the org part is you, so only the courier is shown (full name on hover). */}
                  {linesMode && <td className={td} title={b.line || undefined}>{b.line ? b.line.replace(/\s*\([^)]*\)\s*$/, '') || b.line : '—'}</td>}
                  {/* Company (person's name on hover), and the phone to call while the booking is live (same rule as the pop-up:
                      not on a declined / cancelled one). WhatsApp / e-mail are in the pop-up the row opens. */}
                  <td className={td}>
                    <p className="max-w-[220px] truncate" title={shipperName}>{b.customerID?.companyName || shipperName}</p>
                    {stage !== 'closed' && digitsOnly(b.customerID?.phone) && (
                      <a href={`tel:${digitsOnly(b.customerID?.phone)}`} onClick={(e) => e.stopPropagation()} className="mt-0.5 inline-flex items-center gap-1 text-[11px] tabular-nums text-slate-500 hover:text-purple-700 hover:underline dark:text-[#8fb0cf]">
                        <Phone size={11} /> {digitsOnly(b.customerID?.phone)}
                      </a>
                    )}
                  </td>
                  <td className={`${td} whitespace-nowrap tabular-nums`}>
                    {b.pickupPincode} <ArrowRight size={11} className="inline text-slate-400" /> {b.dropPincode}
                    <p className="text-[11px] font-normal text-slate-500">{b.totalBoxes} box{b.totalBoxes === 1 ? '' : 'es'} · {b.totalChargeableWeight} kg</p>
                  </td>
                  <td className={`${td} whitespace-nowrap text-right font-bold tabular-nums text-slate-900 dark:text-white`}>₹{(b.freightCharge || b.invoiceValue || 0).toLocaleString('en-IN')}</td>
                  <td className={`${td} tabular-nums whitespace-nowrap`}>
                    {b.pickupDate ? <>{fmtPickupDay(b.pickupDate)}{b.pickupTime && `, ${fmtClock(b.pickupTime)}`}</> : '—'}
                  </td>
                  {/* The deadline lives in the Status pill (the column people read), in the urgency colour; one signal, not a chip too. */}
                  <td className={td}>
                    {(() => {
                      const [main, sub] = STATUS_LABEL[stage](b).split(' · ');
                      return (
                        <div className="flex flex-wrap items-center gap-1.5 whitespace-nowrap">
                          {urgency
                            ? <span className={`rounded-full px-3 py-1 text-[13px] font-bold ${look!.pill}`}>{urgency.pill}</span>
                            : <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${STATUS_TONE[stage]}`}>{main}</span>}
                          {sub && !urgency && <span className={`text-[11px] ${stage === 'done' ? 'text-emerald-700 dark:text-emerald-300' : 'text-amber-700 dark:text-amber-300'}`}>{sub}</span>}
                          {isNew && <span className="rounded-full bg-blue-600 px-2 py-0.5 text-[11px] font-medium text-white">New</span>}
                        </div>
                      );
                    })()}
                    {['pending', 'acknowledged'].includes(b.transporterAckStatus) && !b.shipmentStatus && b.ackDueAt && <p className="mt-1 text-[11px] font-semibold text-amber-700 dark:text-amber-300">Reply by {new Date(b.ackDueAt).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</p>}
                    {b.transporterAckStatus === 'declined' && !b.ackExpired && b.transporterDeclineReason && <p className="mt-1 max-w-[200px] truncate text-[11px] text-slate-500" title={b.transporterDeclineReason}>{b.transporterDeclineReason}</p>}
                    {(() => { const s = b.deliveryRating?.score || b.whatsappRating?.score; const c = b.deliveryRating?.comment; return s ? <p className="mt-1 max-w-[220px] truncate text-[11px] text-amber-600 dark:text-amber-300" title={c || undefined}>{'★'.repeat(s)}{'☆'.repeat(5 - s)}{c && <span className="text-slate-500"> · {c}</span>}</p> : null; })()}
                  </td>
                  {/* Looked up, not read first: muted monospace, purple only on hover. */}
                  {showLr && <td className={`${td} whitespace-nowrap`}>{b.lrNumber ? <button type="button" onClick={(e) => { e.stopPropagation(); trackAwb(b.lrNumber!, linesMode ? b.lineId : undefined); }} title="Track on the courier's site" className="font-mono text-xs text-slate-500 underline-offset-2 hover:text-purple-700 hover:underline dark:text-[#8fb0cf]">{b.lrNumber}</button> : <span className="text-slate-300">—</span>}</td>}
                  {/* While a reply is pending, the reply itself is on the row (Confirm / Decline); the rarer Acknowledge and Details
                      sit under More. On every other row the row click (pop-up) is the action. */}
                  <td className={td} onClick={(e) => e.stopPropagation()}>
                    {(isPending || isAckedOnly) && (
                      <div className="flex items-center gap-1.5 whitespace-nowrap">
                        <button type="button" disabled={actingOn === b._id} onClick={() => setAckStatus(b._id, 'confirmed')}
                          className="inline-flex items-center gap-1 rounded-md bg-purple-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-purple-700 disabled:opacity-50">
                          <CheckCircle2 size={13} /> Confirm
                        </button>
                        <button type="button" disabled={actingOn === b._id} onClick={() => handleDeclineClick(b)}
                          className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-red-600 hover:bg-red-50 disabled:opacity-50 dark:border-[#1d3f5c] dark:bg-transparent">
                          <XCircle size={13} /> Decline
                        </button>
                        <ActionsMenu iconOnly items={[
                          ...(isPending ? [{ label: 'Acknowledge', icon: <ThumbsUp size={13} />, disabled: actingOn === b._id, onClick: () => setAckStatus(b._id, 'acknowledged') }] : []),
                          { label: 'Booking details', icon: <FileText size={13} />, onClick: () => setViewingBooking(b) },
                          ...(canRemove(b) && !readOnlyLogin ? [{ label: 'Remove from my list', icon: <Trash2 size={13} />, tone: 'danger' as const, onClick: () => removeForMe(b) }] : []),
                        ]} />
                      </div>
                    )}
                    {stage === 'inTransit' && !readOnlyLogin && (
                      <button type="button" disabled={actingOn === b._id} onClick={() => markDeliveredRow(b)}
                        className="inline-flex items-center gap-1 whitespace-nowrap rounded-md bg-purple-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-purple-700 disabled:opacity-50">
                        <CheckCircle2 size={13} /> Mark delivered
                      </button>
                    )}
                    {!(isPending || isAckedOnly) && urgency?.level === 'stale' && canRemove(b) && !readOnlyLogin && (
                      <button type="button" onClick={() => removeForMe(b)}
                        className="inline-flex items-center gap-1 rounded-md border border-red-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-red-600 hover:bg-red-50 whitespace-nowrap dark:bg-transparent">
                        <Trash2 size={13} /> Remove
                      </button>
                    )}
                  </td>
                </tr>
              );
            };
            // The table scrolls inside its own box so the header stays pinned (sticky did nothing inside an overflow-x wrapper that
            // never scrolls vertically, so the column names scrolled away).
            // LR / AWB column only when a row in the list has one (never on Needs reply): no column of dashes.
            const renderTable = (list: Booking[], showLr = list.some((b) => b.lrNumber)) => (
              <div className="max-h-[calc(100vh-9rem)] overflow-auto rounded-xl border border-slate-200 dark:border-[#1d3f5c]">
                <table className={`w-full border-collapse ${linesMode ? '' : 'min-w-[960px]'}`}>
                  <thead className="sticky top-0 z-10">
                    <tr>
                      <th className={`${th} w-8 !pr-0`}>
                        <input type="checkbox" aria-label="Select all bookings shown" checked={list.length > 0 && list.every((b) => selected.has(b._id))}
                          onChange={(e) => toggleSelected(list.map((b) => b._id), e.target.checked)} className="h-4 w-4 cursor-pointer rounded border-slate-300 accent-purple-600" />
                      </th>
                      <th className={th}>Booking</th>
                      {linesMode && <th className={th}>Courier</th>}
                      <th className={th}>Shipper</th>
                      <th className={th}>Route / load</th>
                      <th className={thR}>Freight</th>
                      <th className={th}>Pickup</th>
                      <th className={th}>Status</th>
                      {showLr && <th className={th}>LR / AWB</th>}
                      <th className={th}>Actions</th>
                    </tr>
                  </thead>
                  <tbody>{list.map((b) => renderRow(b, showLr))}</tbody>
                </table>
              </div>
            );

            {
              const tab = stageTab ?? 'pendingAccept';
              const shown = tab === 'all' ? [...filtered].sort(byCreatedDesc) : byStage[tab] || [];
              const hint = tab === 'all' ? 'Every booking, newest first.' : STAGE_TABS.find((t) => t.key === tab)?.hint;
              // KPI strip: one card, one tile per stage, label and count on the same line (same look as the stats card above).
              // The selected tile is the filter; amber count = bookings waiting on you.
              const tiles = [
                ...STAGE_TABS.map((t) => ({ key: t.key as Stage | 'all', label: t.label, n: byStage[t.key]?.length || 0, action: t.action })),
                { key: 'all' as const, label: 'All', n: filtered.length, action: false },
              ];
              return (
                <div>
                  {/* KPI cards, one neutral look (KPI_ICON): big count over a sentence-case label. The chosen card is the only purple
                      one (border, tint, filled icon), so the active filter is obvious even when two counts are equal. */}
                  <div className="mb-3 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
                    {tiles.map((t) => {
                      const on = tab === t.key;
                      const Icon = KPI_ICON[t.key];
                      const countTone = t.n === 0 ? 'text-slate-400 dark:text-[#6f93b8]' : t.action ? 'text-[#b45309] dark:text-[#fbbf24]' : 'text-slate-900 dark:text-white';
                      return (
                        <button
                          key={t.key}
                          type="button"
                          onClick={() => setStageTab(t.key)}
                          aria-pressed={on}
                          className={`flex items-center gap-3 rounded-xl border px-4 py-3 text-left transition ${on
                            ? 'border-purple-600 bg-purple-50 shadow-sm ring-1 ring-purple-600 dark:border-purple-400 dark:bg-purple-900/20 dark:ring-purple-400'
                            : 'border-slate-200 bg-white hover:border-slate-300 hover:shadow-sm dark:border-[#1d3f5c] dark:bg-[#0d2438]'}`}
                        >
                          <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg ${on ? 'bg-purple-600 text-white' : 'bg-slate-100 text-slate-500 dark:bg-white/10 dark:text-[#8fb0cf]'}`}><Icon size={20} /></span>
                          <span className="min-w-0">
                            <span className={`block text-2xl font-extrabold leading-7 tabular-nums ${countTone}`}>{t.n}</span>
                            <span className={`flex items-center gap-1.5 text-xs font-semibold leading-tight ${on ? 'text-purple-800 dark:text-purple-200' : 'text-slate-600 dark:text-[#8fb0cf]'}`}>
                              {t.label}
                              {t.key === 'pendingAccept' && newCount > 0 && <span className="h-2 w-2 flex-none rounded-full bg-red-500" aria-label="New booking" />}
                            </span>
                          </span>
                        </button>
                      );
                    })}
                  </div>
                  {/* Search + filters on one line (as on the shipper's page), then Refresh. */}
                  <div className="mb-2 flex flex-wrap items-center gap-2">
                    <div className="relative min-w-[240px] flex-1">
                      <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                      <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search by booking ID, LR / AWB, shipper, phone or pincode..." aria-label="Search bookings"
                        className="w-full rounded-lg border border-slate-300 bg-white py-2 pl-9 pr-4 text-sm shadow-sm placeholder-slate-400 transition focus:border-blue-600 focus:outline-none focus:ring-1 focus:ring-blue-600 dark:border-[#1d3f5c] dark:bg-[#0d2438] dark:text-white" />
                    </div>
                    {linesMode && couriers.length > 1 && (
                      <select aria-label="Courier" value={courier} onChange={(e) => setCourier(e.target.value)}
                        className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-700 shadow-sm focus:border-blue-600 focus:outline-none focus:ring-1 focus:ring-blue-600 dark:border-[#1d3f5c] dark:bg-[#0d2438] dark:text-white">
                        <option value="">All couriers</option>
                        {couriers.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
                      </select>
                    )}
                    <select aria-label="Order" value={sort} onChange={(e) => setSort(e.target.value as 'pickup' | 'latest' | 'oldest')}
                      className="ml-auto rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-700 shadow-sm focus:border-blue-600 focus:outline-none focus:ring-1 focus:ring-blue-600 dark:border-[#1d3f5c] dark:bg-[#0d2438] dark:text-white">
                      <option value="pickup">Most urgent first</option>
                      <option value="latest">Latest first</option>
                      <option value="oldest">Oldest first</option>
                    </select>
                    {/* No Refresh button: the list updates itself every 20 s and when the tab is shown again (see the poll effect). */}
                  </div>
                  {/* While bookings are ticked, the hint line becomes the selection bar (same place, no layout jump). */}
                  {selected.size > 0 ? (() => {
                    // Reply in bulk only to ticked bookings still waiting on a reply (ticks can span tabs: ids survive a tab switch).
                    const replyable = bookings.filter((b) => selected.has(b._id) && awaitingReply(b));
                    const busy = actingOn !== null;
                    return (
                    <div className="mb-3 flex flex-wrap items-center gap-3 rounded-lg border border-purple-200 bg-purple-50 px-3 py-2 text-sm dark:border-purple-800/50 dark:bg-purple-900/20">
                      <span className="font-semibold text-purple-900 dark:text-purple-100">{selected.size} selected</span>
                      {replyable.length > 0 && (
                        <>
                          <button type="button" disabled={busy} onClick={() => confirmMany(replyable)}
                            className="inline-flex items-center gap-1.5 rounded-lg bg-purple-600 px-3 py-1.5 text-sm font-semibold text-white shadow-sm hover:bg-purple-700 disabled:opacity-60">
                            <CheckCircle2 size={14} /> Confirm {replyable.length}
                          </button>
                          <button type="button" disabled={busy} onClick={() => setDeclining(replyable)}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-white px-3 py-1.5 text-sm font-semibold text-red-600 hover:bg-red-50 disabled:opacity-60 dark:bg-transparent">
                            <XCircle size={14} /> Decline {replyable.length}
                          </button>
                        </>
                      )}
                      <button type="button" onClick={() => downloadPdf([...selected])} disabled={pdfBusy || selected.size > 200}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-purple-600 px-3 py-1.5 text-sm font-semibold text-white shadow-sm hover:bg-purple-700 disabled:opacity-60">
                        <Download size={14} /> {pdfBusy ? 'Making PDF…' : 'Download PDF'}
                      </button>
                      <button type="button" onClick={() => setSelected(new Set())} className="text-sm font-medium text-purple-700 hover:underline dark:text-purple-300">Clear</button>
                      {selected.size > 200 && <span className="text-xs text-red-600">At most 200 bookings in one PDF.</span>}
                    </div>
                    );
                  })() : (
                    // No urgent summary banner: the Status pills and "Most urgent first" order already say what to do first.
                    hint && <p className="mb-3 text-xs text-slate-500 dark:text-[#8fb0cf]">{hint}</p>
                  )}
                  {shown.length > 0 ? renderTable(shown) : <p className="text-sm italic text-slate-400 dark:text-[#6f93b8]">{query.trim() ? `No booking in this tab matches "${query.trim()}".` : 'Nothing here right now.'}</p>}
                </div>
              );
            }
          })()}
        </div>
      </div>

      {filesBooking && <BookingFilesModal booking={filesBooking} initialKind={filesKind} onClose={() => setFilesId(null)} onChanged={() => fetchBookings(true)} readOnly={readOnlyLogin}
        onDetails={() => { setViewingBooking(filesBooking); setFilesId(null); }}
        onDownload={() => downloadPdf([filesBooking._id])} downloading={pdfBusy}
        // Declined / cancelled, or stale for more than 3 days (canRemove): a live or delivered one is the record behind billing and MIS.
        onRemove={canRemove(filesBooking) && !readOnlyLogin ? () => { setFilesId(null); removeForMe(filesBooking); } : undefined} />}
      {viewingBooking && (
        <BookingDetailModal booking={viewingBooking} onClose={() => setViewingBooking(null)} onChanged={() => fetchBookings(true)} readOnly={readOnlyLogin} pin={modalPin} />
      )}

      {declining && (
        <DeclineReasonModal
          count={declining.length}
          onPick={(reason) => confirmDecline(reason)}
          onSkip={() => confirmDecline(undefined)}
          onClose={() => setDeclining(null)}
          pin={modalPin}
        />
      )}
    </div>
  );
};

export default BookingsPage;
