import { useEffect, useState } from 'react';
import axios from 'axios';
import toast from 'react-hot-toast';
import { Download, Trash2 } from 'lucide-react';
import { API_BASE_URL } from '../config/apiConfig';
import { HOST } from '../config/host';
import { useAuth } from '../hooks/useAuth';

axios.defaults.withCredentials = true;

// "Your data" on the Profile page: download everything we hold about the account, or delete it (DPDP Act,
// Play Store account-deletion rule). Owner only: hidden for team members, courier-line logins and "Manage rates".
// Backend: GET /api/transporter/auth/export-data, POST /api/transporter/auth/delete-account.
// App only (Fleet, 2026-12-21): people sign in with a code there, so deleting asks for this phrase and a code instead of
// a password. The code goes to the phone and email on the account (POST /auth/delete-account/otp).
const PHRASE = 'DELETE MY ACCOUNT';
const IN_APP = HOST === 'app';

export default function DataRightsCard() {
  const { user, logout } = useAuth();
  const [exporting, setExporting] = useState(false);
  const [open, setOpen] = useState(false);
  const [secret, setSecret] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [phrase, setPhrase] = useState('');
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [wait, setWait] = useState(0);
  useEffect(() => {
    if (wait <= 0) return;
    const t = setTimeout(() => setWait((n) => n - 1), 1000);
    return () => clearTimeout(t);
  }, [wait]);

  if (!user || user.role === 'employee' || user.isLine || user.actingFor) return null;

  const exportData = async () => {
    setExporting(true);
    try {
      const { data } = await axios.get(`${API_BASE_URL}/api/transporter/auth/export-data`);
      const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
      const a = Object.assign(document.createElement('a'), { href: url, download: 'freightcompare-my-data.json' });
      a.click();
      URL.revokeObjectURL(url);
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Could not export your data.');
    } finally {
      setExporting(false);
    }
  };

  const sendCode = async () => {
    if (phrase.trim() !== PHRASE) return;
    setDeleting(true);
    try {
      const { data } = await axios.post(`${API_BASE_URL}/api/transporter/auth/delete-account/otp`);
      setSentTo([data?.sentTo?.phone, data?.sentTo?.email].filter(Boolean).join(' and ') || 'your phone and email');
      setSecret('');
      setWait(data?.resendIn || 30);
    } catch (err: any) {
      if (err?.response?.data?.retryAfter) setWait(err.response.data.retryAfter);
      toast.error(err?.response?.data?.message || 'Could not send the code.');
    } finally {
      setDeleting(false);
    }
  };

  const deleteAccount = async () => {
    if (!secret.trim()) return;
    setDeleting(true);
    try {
      // Password accounts are checked against `password`; Google accounts confirm with the word DELETE.
      const { data } = await axios.post(`${API_BASE_URL}/api/transporter/auth/delete-account`, IN_APP ? { confirm: PHRASE, otp: secret.trim() } : { password: secret, confirm: secret });
      toast.success(data?.message || 'Your account was deleted.');
      logout();
    } catch (err: any) {
      if (IN_APP) { setSecret(''); if (['OTP_EXPIRED', 'OTP_TOO_MANY_ATTEMPTS'].includes(err?.response?.data?.code)) setSentTo(null); }
      toast.error(err?.response?.data?.message || 'Could not delete your account.');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5">
      <h3 className="text-base font-semibold text-slate-900">{IN_APP ? 'Delete account' : 'Your data'}</h3>
      <p className="mt-1 text-sm text-slate-600">{IN_APP ? 'Closes this account and erases its data after 30 days.' : 'Download a copy of everything we hold about this account, or delete the account.'}</p>

      <div className="mt-4 flex flex-wrap gap-3">
        {/* An app WebView cannot save a blob download: the button would do nothing there. */}
        {!IN_APP && <button type="button" onClick={exportData} disabled={exporting}
          className="inline-flex items-center gap-2 rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60">
          <Download size={16} /> {exporting ? 'Preparing…' : 'Download my data'}
        </button>}
        {!open && (
          <button type="button" onClick={() => setOpen(true)}
            className="inline-flex items-center gap-2 rounded-lg border border-red-300 px-4 py-2 text-sm font-medium text-red-700 hover:bg-red-50">
            <Trash2 size={16} /> Delete account
          </button>
        )}
      </div>

      {open && (
        <div className="mt-4 rounded-xl border border-red-200 bg-red-50 p-4">
          <p className="text-sm text-red-800">
            Shippers stop seeing you immediately and everyone on this account is signed out. Your courier lines are deleted too.
            Your details and documents are erased after 30 days; past bookings stay on record without your details.
          </p>
          {IN_APP ? (sentTo === null ? (
            <>
              <label className="mt-3 block text-sm font-medium text-red-900" htmlFor="delete-phrase">Type {PHRASE}</label>
              <input id="delete-phrase" type="text" autoCapitalize="characters" autoComplete="off" spellCheck={false} value={phrase}
                onChange={(e) => setPhrase(e.target.value)} className="mt-1 w-full rounded-lg border border-red-300 bg-white px-3 py-2 text-sm" />
            </>
          ) : (
            <>
              <label className="mt-3 block text-sm font-medium text-red-900" htmlFor="delete-code">Enter the code sent to {sentTo}</label>
              <input id="delete-code" type="text" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={secret}
                onChange={(e) => setSecret(e.target.value.replace(/\D/g, '').slice(0, 6))} className="mt-1 w-full rounded-lg border border-red-300 bg-white px-3 py-2 text-center text-lg tracking-[0.4em]" />
              <button type="button" onClick={sendCode} disabled={wait > 0 || deleting} className="mt-2 text-sm font-medium text-red-800 underline disabled:no-underline disabled:opacity-60">
                {wait > 0 ? `Resend code in ${wait}s` : 'Resend code'}
              </button>
            </>
          )) : (<>
          <label className="mt-3 block text-sm font-medium text-red-900" htmlFor="delete-confirm">
            Enter your password (signed up with Google? type DELETE)
          </label>
          <input id="delete-confirm" type="password" autoComplete="current-password" value={secret}
            onChange={(e) => setSecret(e.target.value)}
            className="mt-1 w-full rounded-lg border border-red-300 bg-white px-3 py-2 text-sm" />
          </>)}
          <div className="mt-3 flex gap-3">
            <button type="button" onClick={IN_APP && sentTo === null ? sendCode : deleteAccount}
              disabled={deleting || (IN_APP && sentTo === null ? phrase.trim() !== PHRASE || wait > 0 : !secret.trim())}
              className="rounded-lg bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-60">
              {IN_APP && sentTo === null ? (deleting ? 'Sending…' : wait > 0 ? `Wait ${wait}s` : 'Send code') : deleting ? 'Deleting…' : 'Delete my account'}
            </button>
            <button type="button" onClick={() => { setOpen(false); setSecret(''); setPhrase(''); setSentTo(null); }}
              className="rounded-lg px-4 py-2 text-sm text-slate-700 hover:bg-white">Cancel</button>
          </div>
        </div>
      )}
    </section>
  );
}
