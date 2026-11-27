import { useState } from 'react';
import axios from 'axios';
import toast from 'react-hot-toast';
import { Download, Trash2 } from 'lucide-react';
import { API_BASE_URL } from '../config/apiConfig';
import { useAuth } from '../hooks/useAuth';

axios.defaults.withCredentials = true;

// "Your data" on the Profile page: download everything we hold about the account, or delete it (DPDP Act,
// Play Store account-deletion rule). Owner only: hidden for team members, courier-line logins and "Manage rates".
// Backend: GET /api/transporter/auth/export-data, POST /api/transporter/auth/delete-account.
export default function DataRightsCard() {
  const { user, logout } = useAuth();
  const [exporting, setExporting] = useState(false);
  const [open, setOpen] = useState(false);
  const [secret, setSecret] = useState('');
  const [deleting, setDeleting] = useState(false);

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

  const deleteAccount = async () => {
    if (!secret.trim()) return;
    setDeleting(true);
    try {
      // Password accounts are checked against `password`; Google accounts confirm with the word DELETE.
      const { data } = await axios.post(`${API_BASE_URL}/api/transporter/auth/delete-account`, { password: secret, confirm: secret });
      toast.success(data?.message || 'Your account was deleted.');
      logout();
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Could not delete your account.');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5">
      <h3 className="text-base font-semibold text-slate-900">Your data</h3>
      <p className="mt-1 text-sm text-slate-600">Download a copy of everything we hold about this account, or delete the account.</p>

      <div className="mt-4 flex flex-wrap gap-3">
        <button type="button" onClick={exportData} disabled={exporting}
          className="inline-flex items-center gap-2 rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60">
          <Download size={16} /> {exporting ? 'Preparing…' : 'Download my data'}
        </button>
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
          <label className="mt-3 block text-sm font-medium text-red-900" htmlFor="delete-confirm">
            Enter your password (signed up with Google? type DELETE)
          </label>
          <input id="delete-confirm" type="password" autoComplete="current-password" value={secret}
            onChange={(e) => setSecret(e.target.value)}
            className="mt-1 w-full rounded-lg border border-red-300 bg-white px-3 py-2 text-sm" />
          <div className="mt-3 flex gap-3">
            <button type="button" onClick={deleteAccount} disabled={deleting || !secret.trim()}
              className="rounded-lg bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-60">
              {deleting ? 'Deleting…' : 'Delete my account'}
            </button>
            <button type="button" onClick={() => { setOpen(false); setSecret(''); }}
              className="rounded-lg px-4 py-2 text-sm text-slate-700 hover:bg-white">Cancel</button>
          </div>
        </div>
      )}
    </section>
  );
}
