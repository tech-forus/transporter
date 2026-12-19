// What only older courier lines still have: their own sign-in, and people already added to them. Nothing new is added here;
// pincodes, rates and the tracking link are edited on the table row.
import { useState } from 'react';
import axios from 'axios';
import toast from 'react-hot-toast';
import { KeyRound, Trash2 } from 'lucide-react';
import { API_BASE_URL } from '../../config/apiConfig';
import CredentialsBox, { type Credentials } from './CredentialsBox';

export interface LineMember { name: string; phone: string; scope: 'all' | 'line'; lineRole: 'primary' | 'backup' | 'operator' | null; hasLogin: boolean }
export interface Line {
  _id: string; courier: string; companyName: string; email: string; kycStatus: string; trackingLink: string;
  coverage: { pincodes: number; zones: string[] };
  // Who can find this courier in the calculator: 'invited' = only the shipper who invited you, 'kyc' = public but waiting for KYC, 'everyone'.
  listing?: 'invited' | 'kyc' | 'everyone';
  ratesStatus: 'none' | 'ok' | 'stale'; ratesUpdatedAt: string | null; ratesUpdatedBy: { name: string; kind: string } | null;
  team: LineMember[];
  /** false = no sign-in of its own: it carries the account's e-mail, so there is nothing to show or reset. */
  ownLogin?: boolean;
}
interface Props { line: Line; onChanged: () => void }

const base = `${API_BASE_URL}/api/transporter/lines`;
const msg = (e: any, fallback: string) => e?.response?.data?.message || fallback;
const ROLE_LABEL: Record<string, string> = { primary: 'Primary', backup: 'Backup', operator: 'Operator' };
const act = 'inline-flex items-center gap-1 whitespace-nowrap text-[11px] font-bold text-blue-700 hover:underline disabled:opacity-60';
const row = 'grid grid-cols-1 gap-1 py-2.5 sm:grid-cols-[120px_1fr] sm:gap-3';
const label = 'text-[10px] font-bold uppercase tracking-wider text-slate-400 sm:pt-1';
export default function LineCard({ line, onChanged }: Props) {
  // A new password signs out whoever is using that login now, so it is confirmed first; the result is shown right here.
  const [confirmReset, setConfirmReset] = useState<string | null>(null); // 'line' or a member's phone
  const [secret, setSecret] = useState<Credentials | null>(null);
  const [busy, setBusy] = useState(false);
  const run = async (fn: () => Promise<void>, fail: string) => { setBusy(true); try { await fn(); } catch (e) { toast.error(msg(e, fail)); } finally { setBusy(false); } };

  const password = (m: LineMember) => run(async () => {
    const r = await axios.post(`${base}/${line._id}/team/${m.phone}/password`);
    setConfirmReset(null);
    setSecret({ title: `New password for ${m.name}`, email: `Mobile ${m.phone.slice(2)}`, password: r.data.password });
    onChanged();
  }, 'Could not create the password.');
  const resetLogin = () => run(async () => {
    const r = await axios.post(`${base}/${line._id}/reset-password`);
    setConfirmReset(null);
    setSecret({ title: `New password for ${line.courier || line.companyName}`, email: line.email, password: r.data.password });
  }, 'Could not reset the password.');
  const confirmBox = (text: string, onYes: () => void) => (
    <div role="alertdialog" aria-label="Confirm new password" className="mt-1.5 flex flex-wrap items-center gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2">
      <span className="text-amber-900">{text}</span>
      <button type="button" disabled={busy} onClick={onYes} className="rounded-md bg-amber-600 px-2.5 py-1 text-[11px] font-bold text-white disabled:opacity-60">Create new password</button>
      <button type="button" disabled={busy} onClick={() => setConfirmReset(null)} className="text-[11px] font-bold text-slate-600">Cancel</button>
    </div>
  );
  const remove = (m: LineMember) => run(async () => { await axios.delete(`${base}/${line._id}/team/${m.phone}`); onChanged(); }, 'Could not remove.');
  return (
    <dl className="divide-y divide-slate-200 dark:divide-[#1d3f5c] border border-slate-200 dark:border-[#1d3f5c] bg-white dark:bg-[#0d2438] px-4 text-xs">
      {line.ownLogin !== false && <div className={row}>
        <dt className={label}>Login</dt>
        <dd>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span className="text-slate-700 dark:text-white">{line.email}</span>
            <button type="button" onClick={() => { setSecret(null); setConfirmReset('line'); }} className={act}><KeyRound size={12} /> New password</button>
          </div>
          {confirmReset === 'line' && confirmBox('This signs out whoever is using this login now.', resetLogin)}
          {secret && !confirmReset && secret.email === line.email && <div className="mt-1.5"><CredentialsBox creds={secret} onClose={() => setSecret(null)} /></div>}
        </dd>
      </div>}

      {line.team.length > 0 && <div className={row}>
        <dt className={label}>People</dt>
        <dd>
            <ul className="divide-y divide-slate-100 dark:divide-[#1d3f5c]">
              {line.team.map((m) => (
                <li key={m.phone} className="py-1.5">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <span className="font-bold text-slate-800 dark:text-white">{m.name}</span>
                    <span className="text-slate-500">+{m.phone.slice(0, 2)} {m.phone.slice(2)}</span>
                    <span className="text-slate-500">{m.scope === 'all' ? 'All couriers (desk)' : ROLE_LABEL[m.lineRole || 'operator']}</span>
                    {m.scope === 'line' && (
                      <span className="ml-auto flex gap-1">
                        {/* A first password needs no warning; replacing one signs that person out. */}
                        <button type="button" title={m.hasLogin ? 'New password' : 'Create login'} aria-label={`New password for ${m.name}`} disabled={busy}
                          onClick={() => { setSecret(null); if (m.hasLogin) setConfirmReset(m.phone); else password(m); }} className="p-1.5 rounded border border-slate-200 hover:bg-slate-50"><KeyRound size={12} /></button>
                        <button type="button" title="Remove" aria-label={`Remove ${m.name}`} disabled={busy} onClick={() => remove(m)} className="p-1.5 rounded border border-slate-200 hover:bg-red-50"><Trash2 size={12} /></button>
                      </span>
                    )}
                  </div>
                  {confirmReset === m.phone && confirmBox(`This signs ${m.name} out now.`, () => password(m))}
                  {secret && !confirmReset && secret.email === `Mobile ${m.phone.slice(2)}` && <div className="mt-1.5"><CredentialsBox creds={secret} onClose={() => setSecret(null)} /></div>}
                </li>
              ))}
            </ul>
        </dd>
      </div>}
    </dl>
  );
}
