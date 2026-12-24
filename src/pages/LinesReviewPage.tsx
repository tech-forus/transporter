// "Review rates" on My transporters: the saved rates of one or more transporters, opened in the same guided steps as setup
// (zone rates, then charges), already filled. /lines/review?lines=<id>,<id>
import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import axios from 'axios';
import toast from 'react-hot-toast';
import { Loader2 } from 'lucide-react';
import { API_BASE_URL } from '../config/apiConfig';
import OnboardPage, { type Partner, type Result } from './OnboardPage';

axios.defaults.withCredentials = true;

const base = `${API_BASE_URL}/api/transporter/lines`;

export default function LinesReviewPage() {
  const navigate = useNavigate();
  const ids = (useSearchParams()[0].get('lines') || '').split(',').filter(Boolean);
  const key = ids.join(',');
  const [result, setResult] = useState<Result | null>(null);

  useEffect(() => {
    let live = true;
    (async () => {
      try {
        const lines: { _id: string; courier: string; companyName: string }[] = (await axios.get(base)).data.lines || [];
        const chosen = lines.filter((l) => ids.includes(l._id));
        if (!chosen.length) throw new Error('none');
        const partners: Partner[] = await Promise.all(chosen.map(async (l) => {
          const d = (await axios.get(`${base}/${l._id}/rates`, { params: { full: 1 } })).data.data;
          const priceRate = { ...(d.priceRate || {}) };
          if (priceRate.reversePickup === undefined) priceRate.reversePickup = false; // unanswered is stored as No
          return {
            lineId: l._id, name: l.courier || l.companyName, courier: l.courier, values: [], assumed: [],
            priceRate, zoneRates: d.zoneRates || {}, service: d.service || [], oda: {}, noPickup: 0, noDelivery: 0, quote: null,
          };
        }));
        if (live) setResult({ partners, notPriced: [], ignored: [] });
      } catch {
        toast.error('Could not open these rates.');
        navigate('/lines', { replace: true });
      }
    })();
    return () => { live = false; };
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!result) return <div className="flex justify-center p-10"><Loader2 className="animate-spin" /></div>;
  return <OnboardPage initial={result} onDone={() => navigate('/lines')} />;
}
