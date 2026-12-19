// The editable cells of a courier's table row: its pincode sheet and its tracking link, each changed where it is shown.
import { useState } from 'react';
import axios from 'axios';
import toast from 'react-hot-toast';
import * as XLSX from 'xlsx';
import { API_BASE_URL } from '../../config/apiConfig';
import { parseServiceabilitySheet, type ServiceRow } from '../../lib/serviceabilitySheet';
import type { Line } from './LineCard';

interface Props { line: Line; onChanged: () => void }

const base = `${API_BASE_URL}/api/transporter/lines`;
const msg = (e: any, fallback: string) => e?.response?.data?.message || fallback;
export const PRIMARY = 'whitespace-nowrap rounded-lg bg-violet-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-violet-700 disabled:opacity-60';
export const QUIET = 'whitespace-nowrap text-[11px] font-semibold text-blue-700 hover:underline disabled:opacity-60';
const CANCEL = 'text-[11px] font-bold text-slate-600';
const zonesOf = (rows: ServiceRow[]) => new Set(rows.map((r) => r.zone.toUpperCase())).size;

export function PincodesCell({ line, onChanged }: Props) {
  const [busy, setBusy] = useState(false);
  // A parsed sheet waiting for "Replace": uploading swaps the courier's whole pincode list, so it is confirmed first.
  const [pending, setPending] = useState<ServiceRow[] | null>(null);
  const run = async (fn: () => Promise<void>, fail: string) => { setBusy(true); try { await fn(); } catch (e) { toast.error(msg(e, fail)); } finally { setBusy(false); } };
  const count = line.coverage.pincodes;

  const saveRows = (rows: ServiceRow[]) => run(async () => {
    const r = await axios.put(`${base}/${line._id}/serviceability`, { service: rows });
    toast.success(`Saved: ${r.data.pincodes.toLocaleString('en-IN')} pincodes in ${r.data.zones.length} zone(s).`);
    setPending(null);
    onChanged();
  }, 'Could not save the sheet.');
  const pickSheet = async (file: File) => {
    const parsed = parseServiceabilitySheet(await file.arrayBuffer());
    if ('error' in parsed) { toast.error(parsed.error); return; }
    // Nothing to lose on a first upload; otherwise show old vs new count and wait for "Replace".
    if (count === 0) await saveRows(parsed.rows);
    else setPending(parsed.rows);
  };
  const download = () => run(async () => {
    const r = await axios.get(`${base}/${line._id}/serviceability`);
    const rows = (r.data.service || []).map((s: { pincode: number; zone: string; isOda: boolean }) => ({ Pincode: s.pincode, Zone: s.zone, ODA: s.isOda ? 'Yes' : 'No' }));
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows, { header: ['Pincode', 'Zone', 'ODA'] }), 'Serviceability');
    XLSX.writeFile(wb, `${line.courier || 'courier'}-pincodes.xlsx`);
  }, 'Could not download the current sheet.');

  return (
    <div className="flex items-center gap-2 whitespace-nowrap">
      {count > 0 && <span className="font-semibold tabular-nums text-slate-800 dark:text-white">{count.toLocaleString('en-IN')}</span>}
      <label title="Excel or CSV with Pincode, Zone and ODA columns. A new sheet replaces the whole list."
        className={`cursor-pointer ${count > 0 ? QUIET : PRIMARY}`}>
        {count > 0 ? 'Replace' : 'Upload'}
        <input type="file" aria-label="Serviceability sheet" accept=".xlsx,.xls,.csv" disabled={busy} className="sr-only"
          onChange={(e) => { const f = e.target.files?.[0]; if (f) { pickSheet(f); e.target.value = ''; } }} />
      </label>
      {count > 0 && <button type="button" disabled={busy} onClick={download} className={QUIET}>Download</button>}
      {pending && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 p-4">
          <div role="alertdialog" aria-label="Replace pincodes" className="w-fit max-w-md whitespace-normal rounded-xl border border-amber-300 bg-amber-50 p-4 text-left">
            <p className="font-bold text-amber-900">
              Replace {count.toLocaleString('en-IN')} pincodes ({line.coverage.zones.length} zones) with {pending.length.toLocaleString('en-IN')} pincodes ({zonesOf(pending)} zones)?
            </p>
            {pending.length < count && <p className="mt-0.5 text-amber-800">The new sheet has {(count - pending.length).toLocaleString('en-IN')} fewer pincodes. Shippers on those pincodes will stop seeing this courier.</p>}
            <div className="mt-2 flex gap-2">
              <button type="button" disabled={busy} onClick={() => saveRows(pending)} className="rounded-lg bg-amber-600 px-3 py-1 text-[11px] font-bold text-white disabled:opacity-60">Replace</button>
              <button type="button" disabled={busy} onClick={() => setPending(null)} className={CANCEL}>Cancel</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export function TrackingCell({ line, onChanged }: Props) {
  const [editing, setEditing] = useState(false);
  const [link, setLink] = useState(line.trackingLink);
  const [busy, setBusy] = useState(false);

  const open = () => { setLink(line.trackingLink); setEditing(true); };
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await axios.patch(`${base}/${line._id}`, { trackingLink: link });
      toast.success('Tracking link saved.');
      setEditing(false);
      onChanged();
    } catch (err) { toast.error(msg(err, 'Could not save the link.')); }
    finally { setBusy(false); }
  };

  if (!editing) {
    return line.trackingLink
      ? <div className="flex items-center gap-2"><span className="font-semibold text-slate-800 dark:text-white" title={line.trackingLink}>Set</span><button type="button" onClick={open} className={QUIET}>Edit</button></div>
      : <button type="button" onClick={open} className={QUIET}>Add</button>;
  }
  return (
    <form onSubmit={save} className="flex items-center gap-2">
      <input autoFocus aria-label="Tracking link" value={link} onChange={(e) => setLink(e.target.value)} onKeyDown={(e) => { if (e.key === 'Escape') setEditing(false); }}
        placeholder="https://…/{awb}" title="The courier's tracking page, with {awb} where the number goes"
        className="min-w-0 flex-1 rounded-lg border border-slate-200 dark:border-[#1d3f5c] bg-white dark:bg-[#0b1b2b] px-2 py-1 text-xs text-slate-900 dark:text-white" />
      <button type="submit" disabled={busy || link === line.trackingLink} className={QUIET}>Save</button>
      <button type="button" onClick={() => setEditing(false)} className={CANCEL}>Cancel</button>
    </form>
  );
}
