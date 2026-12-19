// Add Transporter: the carriers this account sells under its own name (V4 Cargo adds Delhivery, Rivigo). Each gets its own
// contract rates and pincodes, shows to shippers as "Delhivery V4 Cargo", and its bookings reach this account.
import { useCallback, useEffect, useState } from 'react';
import axios from 'axios';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import toast from 'react-hot-toast';
import { Loader2, Plus, Truck, X } from 'lucide-react';
import { API_BASE_URL } from '../config/apiConfig';
import { type Line } from '../components/lines/LineCard';
import LinesTable from '../components/lines/LinesTable';
import OrgDashboard from '../components/lines/OrgDashboard';

axios.defaults.withCredentials = true;

type Gate = 'loading' | 'ok' | 'line_login';

const input = 'w-full px-3 py-2 text-sm border border-slate-200 dark:border-[#1d3f5c] rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white dark:bg-[#0b1b2b]';
const base = `${API_BASE_URL}/api/transporter/lines`;
const errText = (e: any, fallback: string) => e?.response?.data?.message || fallback;

export default function LinesPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const isNew = useLocation().pathname.startsWith('/lines/new'); // two pages: Add new transporter / My transporters
  const [gate, setGate] = useState<Gate>('loading');
  const [lines, setLines] = useState<Line[]>([]);
  const [couriers, setCouriers] = useState<string[]>([]);
  const [suggested, setSuggested] = useState<string[]>([]);
  const [invitedBy, setInvitedBy] = useState<string | null>(null);
  const [courier, setCourier] = useState('');
  const [busy, setBusy] = useState(false);
  const [openByLine, setOpenByLine] = useState<Record<string, number>>({});

  const load = useCallback(async () => {
    try {
      const r = await axios.get(base);
      setLines(r.data.lines || []); setCouriers(r.data.couriers || []); setSuggested(r.data.suggested || []); setInvitedBy(r.data.invitedBy || null); setGate('ok');
    } catch (e: any) {
      const code = e?.response?.data?.code;
      setGate(code === 'OWNER_ONLY' ? 'line_login' : 'ok');
      if (!code) toast.error(errText(e, 'Could not load your transporters.'));
    }
  }, []);
  useEffect(() => { load(); }, [load]);

  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await axios.post(base, { courier });
      setCourier(''); await load(); navigate('/lines');
    } catch (err: any) { toast.error(errText(err, 'Could not add the transporter.')); }
    finally { setBusy(false); }
  };

  if (gate === 'loading') return <div className="p-10 flex justify-center"><Loader2 className="animate-spin" /></div>;

  if (gate === 'line_login') return (
    <div className="max-w-2xl mx-auto p-6"><p className="text-sm text-slate-600">This is a partner login. Only the main account can add transporters.</p></div>
  );

  return (
    <div className="max-w-6xl mx-auto p-4 sm:p-6 space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-extrabold text-slate-900 dark:text-white flex items-center gap-2"><Truck size={20} /> {isNew ? 'Add new transporter' : 'My transporters'}</h1>
          <p className="text-xs text-slate-500 dark:text-[#8fb0cf]">Shippers see each as "Delhivery {user?.companyName || 'Your Company'}" once it has pincodes and rates.</p>
        </div>
        <Link to={isNew ? '/lines' : '/lines/new'}
          className="inline-flex items-center gap-2 rounded-xl border border-slate-300 dark:border-[#1d3f5c] bg-white dark:bg-transparent px-4 py-2 text-xs font-bold text-slate-700 dark:text-white hover:bg-slate-50">
          {isNew ? <X size={14} /> : <Plus size={14} />} {isNew ? 'My transporters' : 'Add new transporter'}
        </Link>
      </div>

      {/* Bookings are on the Dashboard; this screen only needs each courier's open-booking count for its table. */}
      <OrgDashboard silent onOpenByLine={setOpenByLine} />

      {isNew && (
        <div className="space-y-3">
          {suggested.length > 0 && (
            <div className="rounded-2xl border border-amber-200 bg-amber-50 p-3 text-xs">
              <p className="font-bold text-amber-900">You ticked these at signup. Tap one to add it:</p>
              <div className="mt-2 flex flex-wrap gap-2">
                {suggested.map((c) => <button key={c} type="button" onClick={() => setCourier(c)} className={`rounded-full border px-3 py-1 font-bold ${courier === c ? 'border-amber-500 bg-amber-500 text-white' : 'border-amber-300 bg-white text-amber-800'}`}>{c}</button>)}
              </div>
            </div>
          )}
          <form onSubmit={add} className="rounded-2xl border border-slate-200 dark:border-[#1d3f5c] p-4 grid grid-cols-1 sm:grid-cols-[1fr_auto] gap-3 items-end">
            <label className="text-xs font-bold text-slate-600 dark:text-[#8fb0cf]">Transporter name
              <input id="line-courier" list="line-couriers" className={input} value={courier} onChange={(e) => setCourier(e.target.value)} placeholder="Delhivery" required />
              <datalist id="line-couriers">{couriers.map((c) => <option key={c} value={c} />)}</datalist>
            </label>
            <button disabled={busy} className="inline-flex items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-2 text-xs font-bold text-white disabled:opacity-50"><Plus size={14} /> Add</button>
          </form>
        </div>
      )}

      {lines.some((l) => l.listing === 'kyc') && (
        <div role="status" className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          <p className="font-bold">These transporters are not visible to shippers yet</p>
          <p className="mt-0.5 text-xs">
            {lines[0]?.kycStatus === 'rejected'
              ? 'A KYC document was rejected. Re-upload it from your profile; the reason is in the e-mail we sent.'
              : 'Your KYC is under review. Shippers can find them in their search only after our team verifies it. You will get a message here and on WhatsApp when it is done.'}
          </p>
        </div>
      )}

      {!isNew && <section aria-label="Transporters">
        <LinesTable lines={lines} openByLine={openByLine} onChanged={load} invitedBy={invitedBy} />
      </section>}
    </div>
  );
}
