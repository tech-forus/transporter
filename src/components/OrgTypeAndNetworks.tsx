// The logistics network, asked on the Google profile step. Only the saved list is sent: "Independent" and "Other" are not networks.
// Every account is a transporter: the carriers it sells are added afterwards on "Add Transporter".
import { NETWORK_OPTIONS } from '../utils/transporterLogo';

interface Props { networks: string[]; onNetworks: (next: string[]) => void }

const CHOICES = NETWORK_OPTIONS.filter((o) => o.value !== 'independent' && o.value !== 'other');

export default function OrgTypeAndNetworks({ networks, onNetworks }: Props) {
  const toggle = (v: string) => onNetworks(networks.includes(v) ? networks.filter((n) => n !== v) : [...networks, v]);
  return (
    <div>
      <p className="text-[12px] font-medium text-slate-600 mb-1.5">Logistics network (optional)</p>
      <div className="flex flex-wrap gap-1.5">
        {CHOICES.map((o) => {
          const on = networks.includes(o.value);
          return (
            <label key={o.value} className={`cursor-pointer rounded-full border px-2.5 py-1 text-xs font-semibold ${on ? 'border-amber-500 bg-amber-500 text-white' : 'border-slate-300 bg-white text-slate-700'}`}>
              <input type="checkbox" className="sr-only" checked={on} onChange={() => toggle(o.value)} aria-label={o.value} />
              {o.value}
            </label>
          );
        })}
      </div>
    </div>
  );
}
