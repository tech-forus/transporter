import React, { useEffect, useRef, useState } from 'react';
import { MapPin } from 'lucide-react';

export interface PickupChoice { pincode: string; radiusKm: number }

interface Props {
  /** Pincode taken from the office address; the pickup is assumed to be here until the user changes it. */
  addressPincode: string | null;
  value: PickupChoice;
  onChange: (v: PickupChoice) => void;
  /** Zone this pickup pincode falls in (from the uploaded service list), or null when it is not in the list. */
  zone: string | null;
  /** The carrier's service zones; pickup areas are picked from these. */
  zones: string[];
  /** Zones the carrier picks up from as standard (priceRate.originZones). Empty = all zones. */
  pickupZones: string[];
  onPickupZonesChange: (zones: string[]) => void;
  pincodeCount: number;
  odaCount: number;
  onEditZones: () => void;
  /** Bumped by the parent to open the pincode field and scroll to it. */
  editSignal?: number;
}

// One question instead of re-asking for an address: "do you pick up from the pincode we already have?", then the standard
// areas: zones picked up from (priceRate.originZones, which the calculator honours) and the zones delivered to.
const PickupReachCard: React.FC<Props> = ({ addressPincode, value, onChange, zone, zones, pickupZones, onPickupZonesChange, pincodeCount, odaCount, onEditZones, editSignal }) => {
  const root = useRef<HTMLDivElement>(null);
  const [editing, setEditing] = useState(false);
  const [customising, setCustomising] = useState(false);
  useEffect(() => {
    if (!editSignal) return;
    setEditing(true);
    root.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }, [editSignal]);
  const pin = value.pincode || addressPincode || '';
  const sameAsAddress = !!addressPincode && pin === addressPincode;
  const all = pickupZones.length === 0 || zones.every(z => pickupZones.includes(z));
  const picked = zones.filter(z => pickupZones.includes(z));
  // Every zone on = no limit (saved as empty); never let the last zone go off.
  const toggle = (z: string) => {
    const cur = all ? zones : zones.filter(x => pickupZones.includes(x));
    const next = cur.includes(z) ? cur.filter(x => x !== z) : [...cur, z];
    if (next.length === 0) return;
    onPickupZonesChange(next.length === zones.length ? [] : next);
  };

  return (
    <div ref={root} className="mt-4 rounded-xl border border-slate-200 dark:border-[#1d3f5c] p-3 sm:p-4 space-y-3">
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

      {zones.length > 0 && (
        <div className="space-y-2">
          <p className="text-sm text-slate-700 dark:text-white">
            <span className="font-semibold">Pick up from:</span>{' '}
            {all ? `all ${zones.length} zones` : picked.length <= 3 ? picked.join(', ') : `${picked.length} of ${zones.length} zones`}
            <button type="button" onClick={() => setCustomising(v => !v)} className="ml-2 text-xs font-bold text-blue-600 hover:text-blue-800">
              {customising ? 'Done' : 'Change'}
            </button>
          </p>
          {customising && (
            <>
              <p className="text-xs text-slate-500 dark:text-[#8fb0cf]">Tap a zone to switch it on or off. Shippers in a switched-off zone will not get your quote.</p>
              <div className="flex flex-wrap gap-1.5">
                {zones.map(z => {
                  const on = all || pickupZones.includes(z);
                  return (
                    <button
                      key={z}
                      type="button"
                      aria-pressed={on}
                      onClick={() => toggle(z)}
                      className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold transition-colors ${on ? 'border-blue-600 bg-blue-600 text-white' : 'border-slate-200 dark:border-[#1d3f5c] bg-white dark:bg-[#0d2438] text-slate-400 dark:text-[#8fb0cf]'}`}
                    >
                      {z}
                    </button>
                  );
                })}
              </div>
            </>
          )}
          <p className="text-sm text-slate-700 dark:text-white">
            <span className="font-semibold">Deliver to:</span>{' '}
            all {zones.length} zone{zones.length === 1 ? '' : 's'}, {pincodeCount.toLocaleString()} pincodes
            {odaCount > 0 ? <span className="text-slate-500 dark:text-[#8fb0cf]"> · {odaCount.toLocaleString()} are ODA (out of delivery area), charged extra</span> : null}
            <button type="button" onClick={onEditZones} className="ml-2 text-xs font-bold text-blue-600 hover:text-blue-800">Edit service zones</button>
          </p>
        </div>
      )}
    </div>
  );
};

export default PickupReachCard;
