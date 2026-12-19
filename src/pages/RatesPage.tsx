import React, { useEffect, useState } from 'react';
import axios from 'axios';
import { Link, Navigate, useLocation } from 'react-router-dom';

import {
  Truck, Receipt, Grid3x3, Route, ArrowLeft, Loader, AlertTriangle,
  Pencil, Info,
} from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import { API_BASE_URL } from '../config/apiConfig';
import { useReportIframeHeight } from '../hooks/useReportIframeHeight';
import { useRateSetup } from '../hooks/useRateSetup';
import { describeCharges } from '../components/ChargesEditor';
import { sortOrigins, type Slab, type Zones } from '../utils/weightSlabs';

// --- Same shapes as ProfilePage.tsx — this page just renders the tabular/
// bulk pricing data that used to live at the bottom of the profile page, so
// the profile itself stays short and scannable. ---
interface LaneRate {
  originPincode?: string;
  destinationPincode?: string;
  price?: number;
  vehicleType?: string;
  maxCapacityKg?: number;
  bedLengthFt?: number;
  bedWidthFt?: number;
  bedHeightFt?: number;
}

interface TransporterProfile {
  accountType?: 'business' | 'individual';
  individualLaneRates?: LaneRate[];
}

type VarFixed = { variable?: number; fixed?: number };
type MixedCharge = number | VarFixed | { maxWeight: number; charge: number }[] | undefined | null;

interface PriceConfig {
  priceRate: {
    minWeight?: number;
    docketCharges?: MixedCharge;
    fuel?: MixedCharge;
    minCharges?: MixedCharge;
    rovCharges?: VarFixed;
    insuaranceCharges?: VarFixed;
    odaCharges?: VarFixed;
    codCharges?: VarFixed;
    prepaidCharges?: VarFixed;
    topayCharges?: VarFixed;
    handlingCharges?: VarFixed;
    fmCharges?: VarFixed;
    appointmentCharges?: VarFixed;
    greenTax?: MixedCharge;
    daccCharges?: MixedCharge;
    miscellanousCharges?: MixedCharge;
    hamaliCharges?: MixedCharge;
    chequeHandlingCharges?: number;
    divisor?: number;
    weightSlabs?: Slab[];
    reversePickup?: boolean;
    pickupCutoff?: string;
    closedDays?: number[];
  };
  zoneRates?: Record<string, Record<string, number>>;
}

// Capacity can arrive either as a straight max weight, or as raised-bed
// dimensions (no weight rating on file) — show whichever the record
// actually has instead of always falling back to "-".
const formatCapacity = (lane: LaneRate): string => {
  if (lane.maxCapacityKg) return `${lane.maxCapacityKg} kg`;
  const { bedLengthFt, bedWidthFt, bedHeightFt } = lane;
  if (bedLengthFt || bedWidthFt || bedHeightFt) {
    return `${bedLengthFt || '-'} × ${bedWidthFt || '-'} × ${bedHeightFt || '-'} ft`;
  }
  return '-';
};

interface FieldDef {
  label: string;
  value: string | number | null | undefined | false;
  icon: React.ReactNode;
}

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const hasPrice = (row: Record<string, number> | undefined) => Object.values(row || {}).some((v) => Number(v) > 0);

const RatesPage: React.FC = () => {
  const { user } = useAuth();
  // A page that sent the user here (the go-live popup) says where "Back" returns to.
  const location = useLocation();
  const from = (location.state as { from?: string } | null)?.from;
  const { needsSetup, setupPath, loaded } = useRateSetup();
  const [profile, setProfile] = useState<TransporterProfile | null>(null);
  const [priceConfig, setPriceConfig] = useState<PriceConfig | null>(null);
  const [band, setBand] = useState(-1); // weight band shown in the zone table: -1 = the main (lightest) rates
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // See ProfilePage.tsx's identical call for why — without it the host
  // iframe keeps a stale height and this page scrolls inside its own nested
  // scrollbar instead of the outer page growing to fit it.
  useReportIframeHeight([loading, profile, priceConfig, band]);

  useEffect(() => {
    if (!user?._id) {
      setError('Authentication token not found. Please log in again.');
      setLoading(false);
      return;
    }
    axios
      .get<{ success: boolean; data: TransporterProfile }>(`${API_BASE_URL}/api/transporter/profile/${user._id}`)
      .then((res) => setProfile(res.data.data))
      .catch(() => setError('Could not load your rates. Please try again.'))
      .finally(() => setLoading(false));
  }, [user?._id]);

  useEffect(() => {
    if (!user?._id || profile?.accountType === 'individual') return;
    axios
      .get<{ success: boolean; data: PriceConfig | null }>(`${API_BASE_URL}/api/transporter/price/${user._id}`)
      .then((res) => setPriceConfig(res.data.data))
      .catch(() => {/* rate card section just stays hidden */});
  }, [user?._id, profile?.accountType]);

  // Nothing saved yet: the upload screen is the page, not an empty state that links to it.
  if (needsSetup) return <Navigate to={setupPath} replace />;

  if (loading || !loaded) {
    return (
      <div className="flex items-center justify-center min-h-[60vh] text-slate-500">
        <Loader className="animate-spin mr-3" size={24} />
        <p className="text-lg">Loading Rates...</p>
      </div>
    );
  }

  if (error || !profile) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh] text-red-600 p-4">
        <AlertTriangle className="mb-3" size={40} />
        <p className="text-lg font-semibold text-center">Could not load rates</p>
        <p className="text-slate-600 text-center">{error || 'No data available.'}</p>
        <Link to="/profile" className="mt-4 inline-flex items-center gap-1.5 text-sm font-semibold text-blue-600 hover:text-blue-700">
          <ArrowLeft size={15} /> Back to Profile
        </Link>
      </div>
    );
  }

  const isIndividual = profile.accountType === 'individual';
  const laneRates = profile.individualLaneRates || [];

  const pr = priceConfig?.priceRate;
  // Same reading as the editor (ChargesEditor.describeCharges), so GST, per-kg, ODA types etc. all show.
  const hasCharges = !!pr && describeCharges(pr as Record<string, unknown>).length > 0;
  const described = hasCharges ? describeCharges(pr as Record<string, unknown>, true) : [];
  const rateCardFields: (FieldDef & { group: string })[] = described.map((d) => ({ label: d.label, value: d.value, icon: <Receipt size={16} />, group: d.group }));
  const pickupRules = pr && (hasCharges || pr.reversePickup !== undefined)
    ? [
        { label: 'Reverse pickup', value: pr.reversePickup === undefined ? 'Not answered' : pr.reversePickup ? 'Yes' : 'No' },
        { label: 'Same-day pickup last time', value: pr.pickupCutoff || 'Any time' },
        { label: 'No pickups on', value: pr.closedDays?.length ? pr.closedDays.map((d) => DAYS[d]).join(', ') : 'No weekly off' },
      ]
    : [];

  const slabs = pr?.weightSlabs || [];
  const tables: Zones[] = [priceConfig?.zoneRates || {}, ...slabs.map((sl) => sl.zoneRates || {})];
  const table = tables[band + 1] || tables[0];
  const fromZones = sortOrigins(table).filter((z) => hasPrice(table[z]));
  const toZones = Array.from(new Set(fromZones.flatMap((fz) => Object.keys(table[fz]).filter((tz) => Number(table[fz][tz]) > 0)))).sort((x, y) => x.localeCompare(y));
  const allOrigins = Array.from(new Set(tables.flatMap((t) => Object.keys(t).filter((z) => hasPrice(t[z])))));
  const lightestEnd = Math.min(...slabs.map((sl) => Number(sl.fromKg) || 0).filter((n) => n > 0));

  const nothingToShow = isIndividual ? laneRates.length === 0 : !hasCharges && allOrigins.length === 0;

  // Group the flat list into what a transporter thinks in: the essentials, the
  // extras that apply to some shipments, and the rarely-used optional ones.
  const charges = (group: string) => rateCardFields.filter((f) => f.group === group);
  const columns = [
    [{ title: 'Basic charges', hint: 'Applied on every shipment', items: charges('basic') }],
    [{ title: 'Additional charges', hint: 'Added when they apply', items: charges('additional') }, { title: 'Optional charges', hint: 'Only when the shipper picks them', items: charges('optional') }],
    [{ title: 'Pickup rules', hint: 'When and what you collect', items: pickupRules }],
  ].map((col) => col.filter((g) => g.items.length > 0)).filter((col) => col.length > 0);

  // Heat-map: costlier lanes get a deeper tint. When every lane costs the same there is nothing to show.
  const allRates = fromZones.flatMap((fz) => toZones.map((tz) => Number(table[fz]?.[tz]) || 0)).filter((v) => v > 0);
  const maxRate = Math.max(...allRates, 1);
  const varies = new Set(allRates).size > 1;
  const cellTint = (rate: number) => ({ backgroundColor: `color-mix(in srgb, var(--a600, #2563eb) ${Math.round(6 + 20 * (rate / maxRate))}%, transparent)` });
  const singleOrigin = !isIndividual && allOrigins.length === 1;
  const tab = (active: boolean) => `rounded-full px-3 py-1 text-xs font-bold ring-1 ${active ? 'bg-blue-600 text-white ring-blue-600' : 'bg-white text-slate-600 ring-slate-200 hover:bg-slate-50'}`;

  return (
    <div className="max-w-6xl mx-auto py-2">
      <Link to={from ?? '/profile'} className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-500 hover:text-blue-600 mb-4 transition-colors">
        <ArrowLeft size={16} /> {from ? 'Back' : 'Profile'}
      </Link>

      <div className="flex flex-wrap items-end justify-between gap-4 mb-5">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900">{isIndividual ? 'Lane Rates' : 'Rate Card & Zone Rates'}</h1>
          <p className="text-sm text-slate-500 mt-1">
            {isIndividual ? 'Your pricing per origin-destination lane, as submitted.' : 'What shippers see when they compare you. Keep it current to win more bookings.'}
          </p>
        </div>
        <Link to={nothingToShow && !isIndividual ? '/addprice' : '/profile/rates/edit'} state={nothingToShow && !isIndividual ? { ...(location.state as object | null), upload: true } : location.state} className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm shadow-blue-200 hover:bg-blue-700 transition-colors">
          <Pencil size={15} /> {nothingToShow ? 'Add rates' : 'Edit rates'}
        </Link>
      </div>

      {singleOrigin && (
        <div className="mb-6 flex items-start gap-3 rounded-2xl border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-slate-700">
          <Info size={18} className="mt-0.5 flex-none text-blue-600" />
          <p className="flex-1">
            You have priced only <b>{allOrigins[0]}</b> as a starting zone. If you also pick up from other zones, add those rates so shippers there can book you.
          </p>
          <Link to="/profile/rates/edit" state={location.state} className="flex-none font-semibold text-blue-700 underline">Add rates</Link>
        </div>
      )}

      {nothingToShow && (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-14 text-center">
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-xl bg-blue-50 text-blue-600"><Truck size={22} /></div>
          <p className="font-semibold text-slate-800">No rates saved yet</p>
          <p className="mx-auto mt-1 max-w-sm text-sm text-slate-500">{isIndividual ? 'Add your lanes and prices so shippers can find and book you.' : 'Add your rate card and zone rates so shippers can see your prices.'}</p>
          {/* Nothing saved: a business goes straight to the upload screen (guided setup); an owner-operator to the lane editor. */}
          <Link to={isIndividual ? '/profile/rates/edit' : '/addprice'} state={isIndividual ? location.state : { ...(location.state as object | null), upload: true }} className="mt-4 inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700">
            <Pencil size={14} /> Add rates
          </Link>
        </div>
      )}

      {/* Zone rates first (what matters most), then every charge and pickup rule. */}
      {allOrigins.length > 0 && (
        <section className="mb-4 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-4 py-3">
            <div className="flex items-center gap-2.5">
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-50 text-blue-600"><Grid3x3 size={18} /></span>
              <div>
                <h2 className="text-sm font-bold text-slate-900">Zone-to-zone rates</h2>
                <p className="text-xs text-slate-500">Rupees per kg, from the row zone to the column zone.{varies && ' Darker means costlier.'}</p>
              </div>
            </div>
            {slabs.length > 0 && (
              <div className="flex flex-wrap gap-2" role="tablist" aria-label="Weight bands">
                <button type="button" role="tab" aria-selected={band < 0} onClick={() => setBand(-1)} className={tab(band < 0)}>
                  {Number.isFinite(lightestEnd) ? `Below ${lightestEnd} kg` : 'All weights'}
                </button>
                {slabs.map((sl, i) => (
                  <button key={i} type="button" role="tab" aria-selected={band === i} onClick={() => setBand(i)} className={tab(band === i)}>
                    {sl.fromKg}{sl.toKg ? ` to ${sl.toKg} kg` : ' kg and above'}
                  </button>
                ))}
              </div>
            )}
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm border-separate border-spacing-0">
              <thead>
                <tr>
                  <th className="sticky left-0 z-10 bg-slate-50 px-4 py-2 text-left text-[11px] font-bold uppercase tracking-wider text-slate-500">From \ To</th>
                  {toZones.map((tz) => (
                    <th key={tz} className="bg-slate-50 px-4 py-2 text-center text-xs font-bold text-slate-600">{tz}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {fromZones.map((fz) => (
                  <tr key={fz}>
                    <td className="sticky left-0 z-10 border-t border-slate-100 bg-white px-4 py-2 font-bold text-slate-800">{fz}</td>
                    {toZones.map((tz) => {
                      const rate = Number(table[fz]?.[tz]) || 0;
                      return (
                        <td key={tz} style={rate && varies ? cellTint(rate) : undefined} className="border-t border-slate-100 px-4 py-2 text-center font-semibold tabular-nums text-slate-800">
                          {rate ? `₹${rate}` : <span className="text-slate-400">–</span>}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {columns.length > 0 && (
        <div className="mb-6 grid grid-cols-1 items-start gap-4 md:grid-cols-2 lg:grid-cols-3">
          {columns.map((col) => (
            <div key={col[0].title} className="rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden">
              {col.map((g) => (
                <section key={g.title}>
                  <div className="border-y border-slate-100 bg-slate-50 px-4 py-2 first:border-t-0">
                    <h2 className="text-sm font-bold text-slate-900">{g.title}</h2>
                    <p className="text-xs text-slate-500">{g.hint}</p>
                  </div>
                  <dl className="divide-y divide-slate-100">
                    {g.items.map((f) => (
                      <div key={f.label} className="flex items-center justify-between gap-3 px-4 py-1.5">
                        <dt className="text-[13px] text-slate-600">{f.label}</dt>
                        <dd className={`text-[13px] tabular-nums text-right ${String(f.value).startsWith('Not ') ? 'text-slate-500' : 'font-bold text-slate-900'}`}>{f.value}</dd>
                      </div>
                    ))}
                  </dl>
                </section>
              ))}
            </div>
          ))}
        </div>
      )}

      {isIndividual && laneRates.length > 0 && (
        <section className="rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden">
          <div className="flex items-center gap-3 border-b border-slate-100 px-5 py-4">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-50 text-blue-600"><Route size={18} /></span>
            <h2 className="text-sm font-bold text-slate-900">Your lanes ({laneRates.length})</h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-[11px] font-bold uppercase tracking-wider text-slate-400">
                <tr>
                  <th className="text-left px-5 py-3">Origin</th>
                  <th className="text-left px-5 py-3">Destination</th>
                  <th className="text-left px-5 py-3">Vehicle</th>
                  <th className="text-left px-5 py-3">Capacity</th>
                  <th className="text-right px-5 py-3">Price</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {laneRates.map((lane, idx) => (
                  <tr key={idx} className="hover:bg-slate-50/60">
                    <td className="px-5 py-3 font-semibold tabular-nums text-slate-800">{lane.originPincode || '-'}</td>
                    <td className="px-5 py-3 font-semibold tabular-nums text-slate-800">{lane.destinationPincode || '-'}</td>
                    <td className="px-5 py-3 text-slate-600">{lane.vehicleType || '-'}</td>
                    <td className="px-5 py-3 text-slate-600">{formatCapacity(lane)}</td>
                    <td className="px-5 py-3 text-right font-bold tabular-nums text-slate-900">{lane.price ? `₹${lane.price.toLocaleString('en-IN')}` : '-'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
};

export default RatesPage;
