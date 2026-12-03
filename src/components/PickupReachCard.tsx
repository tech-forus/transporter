import React, { useState } from 'react';
import { MapPin } from 'lucide-react';

export interface PickupChoice { pincode: string; radiusKm: number }

interface Props {
  /** Pincode taken from the office address; the pickup is assumed to be here until the user changes it. */
  addressPincode: string | null;
  value: PickupChoice;
  onChange: (v: PickupChoice) => void;
  /** Zone this pickup pincode falls in (from the uploaded service list), or null when it is not in the list. */
  zone: string | null;
}

// One question instead of re-asking for an address: "do you pick up from the pincode we already have?", then how far around it
// the transporter collects. Radius is 10-100 km; 10 / 50 / 100 are labelled.
const PickupReachCard: React.FC<Props> = ({ addressPincode, value, onChange, zone }) => {
  const [editing, setEditing] = useState(false);
  const pin = value.pincode || addressPincode || '';
  const sameAsAddress = !!addressPincode && pin === addressPincode;

  return (
    <div className="mb-4 rounded-xl border border-slate-200 dark:border-[#1d3f5c] bg-slate-50 dark:bg-[#08141f]/50 p-4 space-y-4">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <MapPin size={16} className="text-blue-600 shrink-0" />
        {editing || !pin ? (
          <>
            <label htmlFor="pickupPincode" className="text-sm font-semibold text-slate-700 dark:text-white">Pickup pincode</label>
            <input
              id="pickupPincode"
              inputMode="numeric"
              maxLength={6}
              autoFocus
              value={value.pincode}
              onChange={e => {
                setEditing(true); // keep the field open after the first digit (it was only open because the pincode was empty)
                onChange({ ...value, pincode: e.target.value.replace(/\D/g, '').slice(0, 6) });
              }}
              className="w-28 rounded-lg border border-slate-300 dark:border-[#1d3f5c] bg-white dark:bg-[#0d2438] px-3 py-1.5 text-sm font-mono text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500/30"
            />
            <button
              type="button"
              disabled={value.pincode.length !== 6}
              onClick={() => setEditing(false)}
              className="rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-blue-700 disabled:opacity-50"
            >
              Done
            </button>
          </>
        ) : (
          <>
            <p className="text-sm text-slate-700 dark:text-white">
              {sameAsAddress ? 'You pick up from ' : 'Pickup pincode '}
              <strong className="font-mono">{pin}</strong>
              {sameAsAddress ? ', the pincode in your address.' : '.'}
              {zone && <span className="ml-1 text-slate-500 dark:text-[#8fb0cf]">Zone {zone}.</span>}
            </p>
            <button type="button" onClick={() => setEditing(true)} className="text-xs font-bold text-blue-600 hover:text-blue-800">
              {sameAsAddress ? 'No, change it' : 'Change'}
            </button>
            {!sameAsAddress && addressPincode && (
              <button type="button" onClick={() => onChange({ ...value, pincode: addressPincode })} className="text-xs font-bold text-blue-600 hover:text-blue-800">
                Use address pincode ({addressPincode})
              </button>
            )}
          </>
        )}
      </div>

      {pin && !zone && (
        <p className="text-xs text-amber-700 dark:text-amber-400">This pincode is not in your service list, so its zone is unknown. Add it under Edit service zones.</p>
      )}

      <div>
        <div className="flex items-baseline justify-between">
          <label htmlFor="pickupRadius" className="text-sm font-semibold text-slate-700 dark:text-white">How far around it do you collect?</label>
          <span className="text-sm font-bold text-blue-600">{value.radiusKm ? `Up to ${value.radiusKm} km` : 'Not set'}</span>
        </div>
        <input
          id="pickupRadius"
          type="range"
          min={10}
          max={100}
          step={10}
          value={value.radiusKm || 10}
          onChange={e => onChange({ ...value, radiusKm: Number(e.target.value) })}
          className="mt-2 w-full accent-blue-600"
        />
        <div className="relative mt-0.5 h-4 text-[11px] font-semibold text-slate-500 dark:text-[#8fb0cf]">
          <span className="absolute left-0">10 km</span>
          <span className="absolute left-[44.4%] -translate-x-1/2">50 km</span>
          <span className="absolute right-0">100 km</span>
        </div>
      </div>
    </div>
  );
};

export default PickupReachCard;
