import React, { useEffect, useState } from 'react';
import { CheckCircle2, MapPin, Pencil, X } from 'lucide-react';
import AddressLocationPicker, { type AddressLocationValue } from './AddressLocationPicker';
import { IS_WEB } from '../config/host';
import { useModalIframePin } from '../hooks/useModalIframePin';

// Business signup, step 1: shows the office address (the GST-registered one until the
// transporter confirms it on the map) and lets them refine it with Google suggestions and a
// map pin. Purely additive — it only reads `gstAddress` and hands back the structured location
// fields the "Confirm Your Office Location" gate already collects, so the GST lookup, its
// autofill and formData.address/state/pincode are never touched.

// Same bar the final signup gate uses, so confirming here skips that gate.
export const isLocationConfirmed = (v: AddressLocationValue): boolean =>
  v.lat != null && v.lng != null && (IS_WEB || !!v.flatNumber.trim()); // Flat No. optional on the website only

const summarize = (v: AddressLocationValue): string =>
  [v.flatNumber, v.buildingName, v.formattedAddress].map((s) => s?.trim()).filter(Boolean).join(', ');

interface Props {
  gstAddress: string;
  value: AddressLocationValue;
  onSave: (v: AddressLocationValue) => void;
}

const OfficeAddressField: React.FC<Props> = ({ gstAddress, value, onSave }) => {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<AddressLocationValue>(value);
  const confirmed = isLocationConfirmed(value);
  const pin = useModalIframePin(open); // keeps the pop-up on the visible screen inside the auto-height iframe

  const openPicker = () => { setDraft(value); setOpen(true); };

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    document.addEventListener('keydown', onKey);
    return () => { document.body.style.overflow = prevOverflow; document.removeEventListener('keydown', onKey); };
  }, [open]);

  const shown = confirmed ? summarize(value) : gstAddress.trim();

  return (
    <>
      <div className="w-full">
        <label className="block text-[13px] font-medium text-slate-600 dark:text-[#8fb0cf] mb-1.5">
          Office address <span className="font-normal text-stone-400">(from GST)</span>
        </label>
        <button
          type="button"
          onClick={openPicker}
          className="group flex w-full flex-wrap items-start gap-x-2 gap-y-1 rounded-lg border border-stone-200 bg-white px-3 py-2.5 text-left transition-colors hover:border-amber-400 focus:outline-none focus:ring-2 focus:ring-amber-400/40"
        >
          <MapPin size={16} className="mt-0.5 flex-none text-stone-400" />
          <span title={shown || undefined} className={`min-w-0 basis-[60%] flex-1 whitespace-normal break-words text-[13px] leading-snug ${shown ? 'text-slate-900' : 'text-stone-400'}`}>
            {shown || 'Add your office address'}
          </span>
          {confirmed ? (
            <span className="flex flex-none items-center gap-1 text-[11px] font-semibold text-green-600">
              <CheckCircle2 size={14} /> Confirmed
            </span>
          ) : (
            <span className="flex flex-none items-center gap-1 text-[11px] font-semibold text-amber-600 group-hover:text-amber-700">
              <Pencil size={13} /> {shown ? 'Edit on map' : 'Add'}
            </span>
          )}
        </button>
      </div>

      {open && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3 backdrop-blur-sm"
          style={pin}
          onMouseDown={(e) => { if (e.target === e.currentTarget) setOpen(false); }}
        >
          <div role="dialog" aria-modal="true" aria-labelledby="office-address-title" className="relative flex max-h-[calc(100vh-1.5rem)] w-full max-w-md md:max-w-3xl flex-col rounded-2xl bg-white p-4 shadow-2xl sm:p-5">
            <button type="button" onClick={() => setOpen(false)} aria-label="Close" className="absolute right-4 top-4 rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600">
              <X size={18} />
            </button>
            <h3 id="office-address-title" className="mb-3 pr-8 text-base font-bold text-slate-800">Confirm your office location</h3>

            <div className="min-h-0 flex-1 overflow-y-auto">
              <AddressLocationPicker
                value={draft}
                onChange={setDraft}
                initialSearchAddress={gstAddress}
                autoRequestLocation={false}
              />
            </div>

            <div className="mt-3 flex items-center gap-3">
              <button type="button" onClick={() => setOpen(false)} className="rounded-lg bg-slate-100 px-4 py-2.5 text-sm font-semibold text-slate-600 transition-colors hover:bg-slate-200">
                Cancel
              </button>
              <button
                type="button"
                disabled={!isLocationConfirmed(draft)}
                onClick={() => { onSave(draft); setOpen(false); }}
                className="flex-1 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-blue-700 disabled:cursor-not-allowed disabled:bg-blue-400"
              >
                Save address
              </button>
            </div>
            {!IS_WEB && !isLocationConfirmed(draft) && (
              <p className="mt-1.5 text-center text-[11px] text-slate-400">Pin your location and add a flat or unit number to save.</p>
            )}
          </div>
        </div>
      )}
    </>
  );
};

export default OfficeAddressField;
