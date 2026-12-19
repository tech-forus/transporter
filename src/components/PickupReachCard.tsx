import React, { useEffect, useRef, useState } from 'react';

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
  /** Bumped by the parent to open the pincode field and scroll to it. */
  editSignal?: number;
}

// One question instead of re-asking for an address: "do you pick up from the pincode we already have?", then the standard
// areas: zones picked up from (priceRate.originZones, which the calculator honours). One row of the pickup settings table.
const PickupReachCard: React.FC<Props> = ({ addressPincode, value, onChange, zone, zones, pickupZones, onPickupZonesChange, editSignal }) => {
  const root = useRef<HTMLDivElement>(null);
  const [editing, setEditing] = useState(false);
  useEffect(() => {
    if (!editSignal) return;
    setEditing(true);
    root.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }, [editSignal]);
  const pin = value.pincode || addressPincode || '';
  const sameAsAddress = !!addressPincode && pin === addressPincode;
  const all = pickupZones.length === 0 || zones.every(z => pickupZones.includes(z));
  const picked = zones.filter(z => pickupZones.includes(z));
  // Tap to add or remove a pickup zone; none or every zone picked = no limit (saved as empty).
  const toggle = (z: string) => {
    const next = picked.includes(z) ? picked.filter(x => x !== z) : [...picked, z];
    onPickupZonesChange(next.length === zones.length ? [] : next);
  };

  return (
    <div ref={root} className="grid items-center gap-x-3 gap-y-1 px-3 py-2 sm:grid-cols-[11rem_minmax(0,1fr)]">
      <span className="text-sm font-semibold text-slate-700 dark:text-white">Pick up from</span>
      <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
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
              onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); if (value.pincode.length === 6) setEditing(false); } }}
              className="w-28 rounded-lg border border-slate-300 dark:border-[#1d3f5c] bg-white dark:bg-[#0d2438] px-3 py-1.5 text-sm font-mono text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500/30"
            />
            <button
              type="button"
              disabled={value.pincode.length !== 6 && picked.length === 0}
              onClick={() => setEditing(false)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-[#1d3f5c] dark:bg-[#0d2438] dark:text-white"
            >
              Done
            </button>
          </>
        ) : (
          <>
            <p className="text-sm text-slate-700 dark:text-white">
              {!all && <><strong>{picked.length <= 3 ? picked.join(', ') : `${picked.length} of ${zones.length} zones`}</strong> · </>}
              <strong className="font-mono">{pin}</strong>
              {all && zone && <span className="ml-1 text-slate-500 dark:text-[#8fb0cf]">· Zone {zone}</span>}
            </p>
            <button type="button" onClick={() => setEditing(true)} className="text-xs font-semibold text-slate-600 underline hover:text-slate-900 dark:text-[#8fb0cf]">
              Change
            </button>
            {!sameAsAddress && addressPincode && (
              <button type="button" onClick={() => onChange({ ...value, pincode: addressPincode })} className="text-xs font-semibold text-slate-600 underline hover:text-slate-900 dark:text-[#8fb0cf]">
                Use address pincode ({addressPincode})
              </button>
            )}
          </>
        )}
      </div>

      {editing && zones.length > 0 && (
        <div className="space-y-1.5">
          <p className="text-xs font-semibold text-slate-600 dark:text-[#8fb0cf]">Or pick the zone(s) you collect from</p>
          <div className="flex flex-wrap gap-1.5">
            {zones.map(z => {
              const on = picked.includes(z);
              return (
                <button
                  key={z}
                  type="button"
                  aria-pressed={on}
                  onClick={() => toggle(z)}
                  className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold transition-colors ${on ? 'border-slate-700 bg-slate-100 text-slate-900 dark:border-white dark:bg-white/10 dark:text-white' : 'border-slate-300 dark:border-[#1d3f5c] bg-white dark:bg-[#0d2438] text-slate-600 dark:text-[#8fb0cf]'}`}
                >
                  {z}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {pin && !zone && (
        <p className="text-xs text-amber-700 dark:text-amber-400">This pincode is not in your service list, so its zone is unknown. Add it under Edit service zones.</p>
      )}

      </div>
    </div>
  );
};

export default PickupReachCard;
