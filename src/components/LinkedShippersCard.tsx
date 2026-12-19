import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import axios from 'axios';
import toast from 'react-hot-toast';
import { API_BASE_URL } from '../config/apiConfig';
import SectionCard from './SectionCard';

axios.defaults.withCredentials = true;

interface LinkRow { linkId: string; shipperName: string; rateMode: 'shared' | 'custom'; bookingCount?: number; lastBookingAt?: string | null }

// Table on wide screens; on a phone each row stacks two cells per line (no sideways scroll).
const GRID = 'grid grid-cols-2 items-center gap-x-4 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)_13rem]';
const shortDate =(d: string) => new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });

const LinkedShippersCard: React.FC = () => {
  const [rows, setRows] = useState<LinkRow[]>([]);
  const load = useCallback(async () => {
    try { setRows((await axios.get(`${API_BASE_URL}/api/vendor-referral/my-links`)).data.data); }
    catch { /* card stays hidden */ }
  }, []);
  useEffect(() => { load(); }, [load]);
  if (rows.length === 0) return null;

  const useShared = async (linkId: string) => {
    if (!window.confirm('Switch back to your shared rates? Your custom rates for this shipper will be replaced.')) return;
    try {
      await axios.put(`${API_BASE_URL}/api/vendor-referral/links/${linkId}/mode`, { mode: 'shared' });
      toast.success('Now using your shared rates'); load();
    } catch { toast.error('Could not switch.'); }
  };

  return (
    <SectionCard title="Shippers you're linked with">
      <div className={`${GRID} hidden border-b border-slate-200 pb-1 text-xs text-slate-500 dark:border-[#1d3f5c] dark:text-[#8fb0cf] sm:grid`}>
        <span>Shipper</span><span>Rates</span><span>Bookings</span><span>Last booking</span><span className="text-right">Actions</span>
      </div>
      <ul className="divide-y divide-slate-100 text-sm dark:divide-[#1d3f5c]">
        {rows.map((r) => (
          <li key={r.linkId} className={`${GRID} gap-y-1 py-2 text-slate-600 dark:text-[#8fb0cf]`}>
            <span className="col-span-2 min-w-0 break-words font-semibold text-slate-800 dark:text-white sm:col-span-1">{r.shipperName}</span>
            <span className={r.rateMode === 'custom' ? 'text-amber-600' : ''}>{r.rateMode === 'custom' ? 'Custom rates' : 'Shared rates'}</span>
            <span>{r.bookingCount || 0}<span className="sm:hidden"> booking{r.bookingCount === 1 ? '' : 's'}</span></span>
            <span><span className="sm:hidden">Last booking: </span>{r.lastBookingAt ? shortDate(r.lastBookingAt) : '—'}</span>
            <span className="flex items-center justify-end gap-x-3 whitespace-nowrap sm:gap-x-5">
              <Link className="font-semibold text-blue-600 hover:underline dark:text-blue-400" to={`/profile/rates/edit?linkId=${r.linkId}`}>{r.rateMode === 'custom' ? 'Edit rates' : 'Customize rates'}</Link>
              {r.rateMode === 'custom' && (
                <button type="button" className="text-xs text-slate-500 hover:text-slate-800 dark:text-[#8fb0cf]" onClick={() => useShared(r.linkId)}>Use shared</button>
              )}
            </span>
          </li>
        ))}
      </ul>
    </SectionCard>
  );
};

export default LinkedShippersCard;
