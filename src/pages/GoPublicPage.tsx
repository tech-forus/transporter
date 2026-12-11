import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import { Eye, Lock, Pencil } from 'lucide-react';
import { usePublicStatus, requestGoPublic } from '../components/GoPublicCard';

const GoPublicPage: React.FC = () => {
  const { status } = usePublicStatus();
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);

  const kycOk = status?.kycStatus === 'verified' || status?.kycStatus === 'exempt';
  const live = status?.visibility === 'public';

  const go = async () => {
    setBusy(true);
    try { await requestGoPublic(); toast.success("You're live! Shippers can now find and book you."); navigate('/dashboard', { replace: true }); }
    catch (e: any) { toast.error(e?.response?.data?.message || 'Could not go live. Try again.'); }
    finally { setBusy(false); }
  };

  return (
    <div className="mx-auto flex max-w-xl flex-col gap-4 p-6">
      <div>
        <h1 className="text-2xl font-black text-slate-900 dark:text-white">{live ? "You're live" : 'Ready to go live?'}</h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-[#a6c1db]">
          {live ? 'Every shipper can find and book you.' : 'Check your rates, then go public. Shippers can book you right away.'}
        </p>
      </div>

      <p className="flex items-start gap-2 rounded-xl bg-slate-100 px-4 py-3 text-sm text-slate-700 dark:bg-white/10 dark:text-[#c9dbec]">
        <Lock size={16} className="mt-0.5 flex-none" />
        <span>Your private rate contracts stay private. Your customers only see your contract prices.</span>
      </p>

      <div className="flex flex-wrap items-center gap-2">
        <Link to="/profile/rates" className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-4 py-2 text-sm font-bold text-slate-700 hover:bg-slate-50 dark:border-white/20 dark:text-white dark:hover:bg-white/10">
          <Eye size={16} /> Preview rates
        </Link>
        <Link to="/profile/rates/edit" className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-4 py-2 text-sm font-bold text-slate-700 hover:bg-slate-50 dark:border-white/20 dark:text-white dark:hover:bg-white/10">
          <Pencil size={16} /> Edit rates
        </Link>
        {!live && (
          <button onClick={go} disabled={busy || !status?.eligible || !kycOk}
            className="rounded-lg bg-[var(--a600,#7c3aed)] px-5 py-2 text-sm font-bold text-white transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40">
            I've checked my rates, go public
          </button>
        )}
      </div>

      {!live && status && !kycOk && (
        <p className="text-sm text-slate-600 dark:text-[#a6c1db]">
          Finish KYC to go live. <Link to="/transporter-kyc" className="font-bold underline underline-offset-2">Open KYC</Link>
        </p>
      )}
    </div>
  );
};

export default GoPublicPage;
