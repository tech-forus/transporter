import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import { clearRatesDraft, loadRatesDraft, ratesDraftKey, saveRatesDraft } from '../utils/ratesDraft';
import axios from 'axios';
import toast from 'react-hot-toast';
import { Plus, Trash2, ArrowLeft, Check, Loader2, AlertTriangle, Maximize2, Minimize2 } from 'lucide-react';
import { API_BASE_URL } from '../config/apiConfig';
import ReconfirmModal, { type DiffItem } from '../components/ReconfirmModal';
import ReversePickupToggle from '../components/ReversePickupToggle';
import PickupCutoffField from '../components/PickupCutoffField';
import RatesSheetUpdate from '../components/RatesSheetUpdate';
import LaneEndFields from '../components/LaneEndFields';
import { useRateSetup } from '../hooks/useRateSetup';
import ChargesEditor, { CHARGE_KEYS, missingRequiredCharges } from '../components/ChargesEditor';
import PriceCutPanel from '../components/PriceCutPanel';
import { scaleZones } from '../utils/scaleZones';
import { bandProblem, newBand, sortOrigins, withBandEnds, type Slab } from '../utils/weightSlabs';

axios.defaults.withCredentials = true;

type Rate = Record<string, any>;
type Zones = Record<string, Record<string, number>>;
interface Lane {
  originPincode: string; destinationPincode: string; price: number; vehicleType: string;
  isCustomVehicle?: boolean; maxCapacityKg?: number; [k: string]: any;
}

// Mirrors freight-compare-backend/config/ftlVehicleCapacity.js (standard vehicles).
const VEHICLES = ['Eeco', '3 Wheeler Loaded', 'Tata Ace', 'Pickup', '10 ft Truck', 'Eicher 14 ft', 'Eicher 19 ft', 'Eicher 20 ft', 'Container 32 ft MXL', '22 ft Container', '40 ft Container'];

const num = (v: string) => (v === '' ? 0 : Number(v));
// Stable per-row id (client only — the server ignores it), so a slow "nearby pincodes" reply lands on
// the right lane even if another lane was deleted while it was in flight.
const newKey = () => Math.random().toString(36).slice(2);
const laneProblem = (l: Lane): string | null => {
  if (!/^\d{6}$/.test(l.originPincode) || !/^\d{6}$/.test(l.destinationPincode)) return 'Pincodes must be 6 digits';
  if (!(Number(l.price) > 0)) return 'Price must be more than 0';
  if (!l.vehicleType.trim()) return 'Pick a vehicle';
  return null;
};


// ---- presentation helpers (no data logic) --------------------------------
const LABELS: Record<string, string> = {
  minWeight: 'Minimum chargeable weight', divisor: 'Volumetric divisor', kFactor: 'K-factor', fuelMax: 'Maximum fuel surcharge',
  chequeHandlingCharges: 'Cheque handling', docketCharges: 'Docket charges', fuel: 'Fuel surcharge', minCharges: 'Minimum charges',
  gstPct: 'GST', rovCharges: 'ROV / FOV charges', odaCharges: 'ODA charges', handlingCharges: 'Handling charges',
  greenTax: 'Green tax / NGT', hamaliCharges: 'Hamali charges', miscellanousCharges: 'Misc / AOC charges', topayCharges: 'To-pay charges',
  codCharges: 'COD / DOD charges', daccCharges: 'DACC charges', insuaranceCharges: 'Insurance charges', prepaidCharges: 'Prepaid charges',
  fmCharges: 'First-mile (FM) charges', appointmentCharges: 'Appointment charges',
};
const humanize = (k: string) => LABELS[k] || k.replace(/([A-Z])/g, ' $1').replace(/^./, (c) => c.toUpperCase()).trim();
const SCALAR_META: Record<string, { prefix?: string; suffix?: string; max?: number; hint?: string }> = {
  chequeHandlingCharges: { prefix: '₹', hint: 'Flat fee for paying by cheque' },
};
const FIELD_CLS ='h-10 w-full rounded-lg border border-slate-200 bg-white text-sm font-semibold tabular-nums text-slate-800 outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 disabled:bg-slate-50 disabled:text-slate-400';

// Rates per kg (zone matrix) can never exceed this.
const ZONE_RATE_MAX = 100;

// Defined at module level so typing never remounts the input (which would drop focus).
// Shows an EMPTY box for 0 (no auto-zero), keeps what the user is typing as a draft
// (so "0.5" works), and never lets the value go above `max`.
const NumField: React.FC<{
  value: number | string; onChange: (v: string) => void; prefix?: string; suffix?: string;
  step?: string; max?: number; cls?: string;
}> = ({ value, onChange, prefix, suffix, step, max, cls }) => {
  const [draft, setDraft] = useState<string | null>(null);
  const shown = draft ?? (value === '' || Number(value) === 0 ? '' : String(value));
  const handle = (raw: string) => {
    if (raw === '' || raw === '-' || Number(raw) < 0) { setDraft(''); onChange(''); return; }
    let next = raw;
    if (max !== undefined && Number(raw) > max) next = String(max);
    setDraft(next);
    onChange(Number.isFinite(Number(next)) ? next : '');
  };
  return (
    <div className="relative">
      {prefix && <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-slate-400">{prefix}</span>}
      <input
        type="number" min={0} max={max} step={step} inputMode="decimal" placeholder="–" value={shown}
        onChange={(e) => handle(e.target.value)} onBlur={() => setDraft(null)}
        className={cls ?? `${FIELD_CLS} ${prefix ? 'pl-7' : 'pl-3'} ${suffix ? 'pr-9' : 'pr-3'}`}
      />
      {suffix && <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs font-semibold text-slate-400">{suffix}</span>}
    </div>
  );
};

const RatesEditorPage: React.FC = () => {
  const [params] = useSearchParams();
  const linkId = params.get('linkId');
  const { user, loginWithToken } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  // Opened straight from another page (a shipper's contract from the go-live popup): Back returns there.
  const from = (location.state as { from?: string } | null)?.from;
  const backTo = linkId && from ? from : '/profile/rates';
  // Unsaved work survives leaving the page (see utils/ratesDraft.ts). `restoredAt` = a draft was put back on open.
  const draftKey = ratesDraftKey(user?._id || 'anon', linkId);
  const [unpublished, setUnpublished] = useState(false);
  const [restoredAt, setRestoredAt] = useState<number | null>(null);
  const [leaveTo, setLeaveTo] = useState<string | null>(null); // the "unpublished changes" dialog, and where Done was heading
  const leaveAfter = useRef<string | null>(null); // go there once the publish succeeded
  const server = useRef<{ priceRate: Rate; zoneRates: Zones; lanes: Lane[] }>({ priceRate: {}, zoneRates: {}, lanes: [] });

  const [loaded, setLoaded] = useState(false);
  const [zonesFull, setZonesFull] = useState(false); // zone matrix as a full-screen overlay
  useEffect(() => {
    if (!zonesFull) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setZonesFull(false); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [zonesFull]);
  // First-time-setup links only for Google/invite accounts — never legacy carriers (see useRateSetup).
  const { needsSetup } = useRateSetup();
  const [individual, setIndividual] = useState(false);
  const [isPublic, setIsPublic] = useState(false);
  const [priceRate, setPriceRate] = useState<Rate>({});
  const [zoneRates, setZoneRates] = useState<Zones>({});
  // "Rank higher" price cut: scales the zone rates (and every weight band) from the values they had when the slider was first moved.
  const [cut, setCut] = useState(0);
  const cutBase = useRef<{ zones: Zones; slabs: Slab[] | null } | null>(null);
  const [band, setBand] = useState(-1); // which weight band the zone table shows: -1 = the main (lightest) rates
  const [lanes, setLanes] = useState<Lane[]>([]);
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [diff, setDiff] = useState<{ items: DiffItem[]; affected: number } | null>(null);
  // Pincodes that came with an uploaded "pincode + price" sheet: sent with the next save, then dropped.
  const [pendingService, setPendingService] = useState<{ pincode: number; zone: string; isOda: boolean }[] | null>(null);
  const [publishing, setPublishing] = useState(false);
  // Lane ends currently fetching their nearby-pincode list; autosave and publish wait for them.
  const [busy, setBusy] = useState(0);
  const onBusy = useCallback((isBusy: boolean) => setBusy((n) => Math.max(0, n + (isBusy ? 1 : -1))), []);
  const timer = useRef<number | undefined>(undefined);
  const dirty = useRef(false);

  // Public masters use an explicit review + confirm; private masters and per-shipper custom rates autosave.
  const explicitPublish = isPublic && !linkId;
  const lanesValid = lanes.every((l) => !laneProblem(l));
  // Same required charges as Add Vendor; nothing is saved while one is empty. A broken weight band also holds the save.
  const slabs: Slab[] = Array.isArray(priceRate.weightSlabs) ? priceRate.weightSlabs : [];
  const slabsProblem = slabs.length ? bandProblem(slabs) : null;
  const chargesMissing = !individual && loaded ? missingRequiredCharges(priceRate).length + (slabsProblem ? 1 : 0) : 0;

  useEffect(() => {
    // A response that lands after a newer load (React dev runs this effect twice) must not overwrite the
    // editor's state — it would wipe edits typed in the meantime.
    let cancelled = false;
    (async () => {
      try {
        const url = linkId
          ? `${API_BASE_URL}/api/vendor-referral/links/${linkId}/rates`
          : `${API_BASE_URL}/api/transporter/price/me/config`;
        const d = (await axios.get(url)).data.data || {};
        if (cancelled) return;
        const isInd = Array.isArray(d.lanes);
        setIndividual(isInd);
        setIsPublic(!linkId && d.visibility === 'public');
        const lanesIn: Lane[] = isInd ? d.lanes.map((l: any) => ({ ...l, price: Number(l.price), _key: newKey() })) : [];
        server.current = { priceRate: d.priceRate || {}, zoneRates: d.zoneRates || {}, lanes: lanesIn };
        const draft = loadRatesDraft(draftKey);
        if (isInd) setLanes(draft?.lanes ? draft.lanes.map((l: any) => ({ ...l, _key: l._key || newKey() })) : lanesIn);
        else { setPriceRate(draft?.priceRate || d.priceRate || {}); setZoneRates(draft?.zoneRates || d.zoneRates || {}); if (draft?.service) setPendingService(draft.service); }
        if (draft) { dirty.current = true; setUnpublished(true); setRestoredAt(draft.savedAt); }
      } catch { if (!cancelled) toast.error('Could not load your rates.'); }
      finally { if (!cancelled) setLoaded(true); }
    })();
    return () => { cancelled = true; };
  }, [linkId, draftKey]);

  const body = individual
    ? { lanes, linkId: linkId || undefined }
    : { priceRate, zoneRates, linkId: linkId || undefined, ...(pendingService ? { service: pendingService } : {}) };
  const put = useCallback((confirmed?: boolean) => axios.put(`${API_BASE_URL}/api/transporter/price/me`, { ...body, confirmed }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [individual, lanes, priceRate, zoneRates, linkId, pendingService]);

  // A change waiting for the autosave timer must not be lost when the user clicks Done / Back (unmount) or
  // refreshes / closes the tab (pagehide) inside that window.
  const pendingSave = useRef(false);
  const putRef = useRef(put);
  putRef.current = put;
  const bodyRef = useRef(body);
  bodyRef.current = body;
  useEffect(() => {
    const flushOnPageHide = () => {
      if (!pendingSave.current) return;
      pendingSave.current = false;
      fetch(`${API_BASE_URL}/api/transporter/price/me`, {
        method: 'PUT', keepalive: true, credentials: 'include',
        headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(bodyRef.current),
      }).catch(() => {});
    };
    window.addEventListener('pagehide', flushOnPageHide);
    return () => {
      window.removeEventListener('pagehide', flushOnPageHide);
      if (pendingSave.current) { pendingSave.current = false; putRef.current().catch(() => {}); }
    };
  }, []);

  const reportError = (e: any, fallback: string) => {
    const errs: string[] | undefined = e?.response?.data?.errors;
    toast.error(errs?.[0] || e?.response?.data?.message || fallback);
  };

  // Autosave (debounced) for private / custom.
  useEffect(() => {
    if (!loaded || explicitPublish || !dirty.current) return;
    // Not saveable right now: drop any queued save too, so leaving the page can't save the incomplete state.
    if ((individual && (!lanesValid || busy > 0)) || chargesMissing > 0) { window.clearTimeout(timer.current); pendingSave.current = false; return; }
    window.clearTimeout(timer.current);
    pendingSave.current = true;
    timer.current = window.setTimeout(async () => {
      pendingSave.current = false;
      setSaveState('saving');
      try { await put(); setSaveState('saved'); dirty.current = false; setPendingService(null); clearRatesDraft(draftKey); setUnpublished(false); setRestoredAt(null); }
      catch (e: any) { setSaveState('error'); reportError(e, 'Could not save.'); }
    }, 800);
    return () => window.clearTimeout(timer.current);
  }, [priceRate, zoneRates, lanes, loaded, explicitPublish, individual, lanesValid, busy, chargesMissing, put]);

  // The draft: written shortly after every edit, and once more on leaving, so nothing typed is lost (even when the
  // required charges are still empty and the server save is held back).
  const draftRef = useRef({ priceRate, zoneRates, lanes, service: pendingService, individual });
  draftRef.current = { priceRate, zoneRates, lanes, service: pendingService, individual };
  const writeDraft = useCallback(() => {
    const d = draftRef.current;
    saveRatesDraft(draftKey, d.individual ? { lanes: d.lanes } : { priceRate: d.priceRate, zoneRates: d.zoneRates, service: d.service });
  }, [draftKey]);
  useEffect(() => {
    if (!loaded || !dirty.current) return;
    setUnpublished(true);
    const t = window.setTimeout(writeDraft, 300);
    return () => window.clearTimeout(t);
  }, [priceRate, zoneRates, lanes, pendingService, loaded, writeDraft]);
  useEffect(() => () => { if (dirty.current) writeDraft(); }, [writeDraft]);

  const discardDraft = () => {
    clearRatesDraft(draftKey); dirty.current = false; setUnpublished(false); setRestoredAt(null); setPendingService(null);
    cutBase.current = null; setCut(0); setPriceRate(server.current.priceRate); setZoneRates(server.current.zoneRates); setLanes(server.current.lanes);
  };
  // Done / back: with unpublished changes ask first (the draft is kept either way).
  const leave = (to: string) => (e: React.MouseEvent) => {
    if (explicitPublish && unpublished) { e.preventDefault(); setLeaveTo(to); }
  };

  const review = async () => {
    if (individual && !lanesValid) { toast.error('Fix the highlighted lanes first.'); return; }
    if (chargesMissing > 0) { toast.error('Fill in the required charges first.'); return; }
    if (busy > 0) { toast.error('Still checking nearby pincodes. Try again in a moment.'); return; }
    setPublishing(true);
    try { await put(); toast.success('No changes to publish.'); clearRatesDraft(draftKey); dirty.current = false; setUnpublished(false); setRestoredAt(null); await finish(); }
    catch (e: any) {
      if (e?.response?.status === 409) setDiff({ items: e.response.data.diff, affected: e.response.data.affectedShippers });
      else reportError(e, 'Could not review changes.');
    } finally { setPublishing(false); }
  };
  // After a successful publish: where the user was heading, else back out of the editor. An organisation owner who was
  // managing a courier's rates goes back to the organisation's courier list.
  const finish = async () => {
    if (leaveAfter.current) { navigate(leaveAfter.current); return; }
    if (user?.actingFor) {
      try { const r = await axios.post(`${API_BASE_URL}/api/transporter/lines/manage-exit`); loginWithToken(r.data.token); navigate('/lines'); return; } catch { /* fall through */ }
    }
    navigate('/profile/rates');
  };
  const confirm = async () => {
    setPublishing(true);
    try { await put(true); setDiff(null); dirty.current = false; setPendingService(null); clearRatesDraft(draftKey); setUnpublished(false); setRestoredAt(null); toast.success('Rates published.'); await finish(); }
    catch (e: any) { reportError(e, 'Could not publish.'); }
    finally { setPublishing(false); }
  };

  const setCharge = (key: string, sub: string | null, value: string) => {
    dirty.current = true;
    setPriceRate((p) => (sub ? { ...p, [key]: { ...(p[key] || {}), [sub]: num(value) } } : { ...p, [key]: num(value) }));
  };
  // Quoting reads `divisor` in some places and `kFactor` in others, so the one field on screen writes both.
  const setDivisor = (value: string) => {
    dirty.current = true;
    setPriceRate((p) => ({ ...p, divisor: num(value), kFactor: num(value) }));
  };
  const setRateKey = (key: string, value: unknown) => {
    dirty.current = true;
    setPriceRate((p) => ({ ...p, [key]: value }));
  };
  const setSlabs = (next: Slab[]) => setRateKey('weightSlabs', withBandEnds(next)); // [] (not undefined) so removing the last band is saved too
  const applyCut = (c: number) => {
    if (!cutBase.current) cutBase.current = { zones: zoneRates, slabs: slabs.length ? slabs : null };
    const b = cutBase.current;
    dirty.current = true; setCut(c);
    setZoneRates(scaleZones(b.zones, c));
    if (b.slabs) setPriceRate((p) => ({ ...p, weightSlabs: b.slabs!.map((sl) => ({ ...sl, zoneRates: scaleZones(sl.zoneRates || {}, c) })) }));
  };
  const resetCut = () => { if (cutBase.current) applyCut(0); cutBase.current = null; setCut(0); };
  const setCell = (from: string, to: string, value: string) => {
    dirty.current = true;
    cutBase.current = null; setCut(0); // a hand edit becomes the new starting point for the slider
    if (band >= 0 && slabs[band]) {
      setSlabs(slabs.map((s, i) => (i === band ? { ...s, zoneRates: { ...s.zoneRates, [from]: { ...(s.zoneRates[from] || {}), [to]: num(value) } } } : s)));
      return;
    }
    setZoneRates((z) => ({ ...z, [from]: { ...(z[from] || {}), [to]: num(value) } }));
  };
  const addBand = () => { setSlabs([...slabs, newBand(slabs, band >= 0 ? slabs[band]?.zoneRates : zoneRates)]); setBand(slabs.length); };
  const removeBand = (i: number) => { setSlabs(slabs.filter((_, idx) => idx !== i)); setBand(-1); };
  const setLane = (i: number, patch: Partial<Lane>) => { dirty.current = true; setLanes((ls) => ls.map((l, idx) => (idx === i ? { ...l, ...patch } : l))); };
  const patchLaneByKey = useCallback((key: string, patch: Partial<Lane>) => {
    dirty.current = true;
    setLanes((ls) => ls.map((l) => (l._key === key ? { ...l, ...patch } : l)));
  }, []);
  const addLane = () => { dirty.current = true; setLanes((ls) => [...ls, { originPincode: '', destinationPincode: '', price: 0, vehicleType: 'Tata Ace', _key: newKey() }]); };
  const removeLane = (i: number) => { dirty.current = true; setLanes((ls) => ls.filter((_, idx) => idx !== i)); };

  if (!loaded) return <div className="flex items-center gap-2 p-6 text-sm text-slate-500"><Loader2 size={16} className="animate-spin" /> Loading your rates…</div>;

  const scalar = Object.entries(priceRate).filter(([k, v]) => typeof v === 'number' && !CHARGE_KEYS.has(k) && k !== 'divisor' && k !== 'kFactor');
  const divisor = Number(priceRate.divisor ?? priceRate.kFactor) || 0;
  const divisorClash = !!priceRate.divisor && !!priceRate.kFactor && priceRate.divisor !== priceRate.kFactor;
  const origins = sortOrigins(server.current.zoneRates); // order from the saved rates, so rows don't jump while typing
  origins.push(...Object.keys(zoneRates).filter((o) => !origins.includes(o)).sort());
  for (let i = origins.length - 1; i >= 0; i--) if (!zoneRates[origins[i]]) origins.splice(i, 1);
  const dests = Array.from(new Set(origins.flatMap((o) => Object.keys(zoneRates[o] || {})))).sort((a, b) => a.localeCompare(b));
  const shown: Zones = band >= 0 && slabs[band] ? slabs[band].zoneRates || {} : zoneRates; // the band on screen
  const lightestEnd = slabs.length ? Math.min(...slabs.map((s) => Number(s.fromKg) || 0).filter((n) => n > 0)) : 0;
  const tab = (active: boolean) => `rounded-full px-3 py-1 text-xs font-bold ring-1 transition ${active ? 'bg-blue-600 text-white ring-blue-600' : 'bg-white text-slate-600 ring-slate-200 hover:bg-slate-50'}`;
  const input = 'h-10 rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-800 outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 disabled:bg-slate-50 disabled:text-slate-400';

  // What the save pill says — one calm line instead of scattered status text.
  const status: { tone: string; text: string; icon: React.ReactNode } | null =
    explicitPublish ? null
    : individual && !lanesValid ? { tone: 'bg-amber-50 text-amber-700 ring-amber-200', text: 'Complete the highlighted lanes to save', icon: <AlertTriangle size={14} /> }
    : chargesMissing > 0 ? { tone: 'bg-amber-50 text-amber-700 ring-amber-200', text: 'Fill the required charges (*) to save', icon: <AlertTriangle size={14} /> }
    : busy > 0 ? { tone: 'bg-slate-100 text-slate-600 ring-slate-200', text: 'Checking nearby pincodes…', icon: <Loader2 size={14} className="animate-spin" /> }
    : saveState === 'saving' ? { tone: 'bg-amber-50 text-amber-700 ring-amber-200', text: 'Saving…', icon: <Loader2 size={14} className="animate-spin" /> }
    : saveState === 'saved' ? { tone: 'bg-emerald-50 text-emerald-700 ring-emerald-200', text: 'All changes saved', icon: <Check size={14} /> }
    : saveState === 'error' ? { tone: 'bg-red-50 text-red-700 ring-red-200', text: 'Not saved. Edit again to retry', icon: <AlertTriangle size={14} /> }
    : { tone: 'bg-slate-100 text-slate-500 ring-slate-200', text: 'Changes save automatically', icon: <Check size={14} /> };

  const card = 'rounded-2xl border border-slate-200 bg-white shadow-sm';
  const embedded = typeof window !== 'undefined' && window.self !== window.top;

  return (
    // Bottom padding leaves space above the footer instead of it hugging the content.
    <div className={`mx-auto max-w-[1500px] pb-20 sm:pb-24 ${embedded ? '' : 'min-h-[75vh]'}`}>
      {/* Action bar: title, live save status, and the primary action. Sticky only standalone — inside the
          website's iframe the host page scrolls, so sticky never engages there and only left a gap / overlap. */}
      <div className={`${embedded ? '' : 'sticky top-20 z-20 bg-white/90 backdrop-blur'} mb-5 rounded-2xl border border-slate-200 bg-white px-4 py-3 shadow-sm sm:px-5`}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Link to={backTo} state={location.state} onClick={leave(backTo)} aria-label="Back" className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 text-slate-500 hover:bg-slate-50 hover:text-blue-600">
              <ArrowLeft size={16} />
            </Link>
            <div>
              <h1 className="text-lg font-extrabold tracking-tight text-slate-900">{linkId ? 'Custom rates for this shipper' : 'Edit your rates'}</h1>
              <p className="text-xs text-slate-500">
                {explicitPublish ? 'Your rates are public. Review changes before they go live.'
                  : linkId ? 'Only this shipper sees these rates.' : 'Update a value and it is saved for you.'}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-3">
            {status && (
              <span className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold ring-1 ${status.tone}`}>{status.icon}{status.text}</span>
            )}
            {!individual && !linkId && (
              <RatesSheetUpdate
                current={{ priceRate, zoneRates }}
                onApply={(next) => { dirty.current = true; setPriceRate(next.priceRate); setZoneRates(next.zoneRates); if (next.service) setPendingService(next.service); }}
              />
            )}
            {explicitPublish && (
              <button onClick={() => { leaveAfter.current = null; review(); }} disabled={publishing} className="rounded-xl bg-emerald-600 px-4 py-2 text-sm font-bold text-white shadow-sm hover:bg-emerald-700 disabled:opacity-60">
                {publishing ? 'Checking…' : 'Review & publish'}
              </button>
            )}
            {!explicitPublish && <Link to="/profile/rates" className="rounded-xl bg-blue-600 px-4 py-2 text-sm font-bold text-white shadow-sm shadow-blue-200 hover:bg-blue-700">Done</Link>}
          </div>
        </div>
      </div>

      {unpublished && (
        <div role="status" className="mb-5 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-sm text-amber-900">
          <span>
            <b>{explicitPublish ? 'Not live yet.' : 'Draft kept.'}</b>{' '}
            {restoredAt ? `We put back your unsaved changes from ${new Date(restoredAt).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}. ` : ''}
            {explicitPublish ? 'Press “Review & publish” to make them live.' : 'It saves once the required charges are filled.'}
          </span>
          <button type="button" onClick={discardDraft} className="text-xs font-bold underline">Discard changes</button>
        </div>
      )}

      {leaveTo && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div role="dialog" aria-modal="true" aria-label="Unpublished changes" className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
            <h3 className="text-lg font-extrabold text-slate-900">Your changes are not live yet</h3>
            <p className="mt-2 text-sm text-slate-600">Shippers still see your old rates. You can publish now, or leave and finish later: we keep your changes as a draft.</p>
            <div className="mt-5 flex flex-wrap justify-end gap-2">
              <button type="button" onClick={() => { setLeaveTo(null); navigate(leaveTo); }} className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-bold text-slate-700">Leave, keep draft</button>
              <button type="button" onClick={() => { leaveAfter.current = leaveTo; setLeaveTo(null); review(); }} className="rounded-xl bg-emerald-600 px-4 py-2 text-sm font-bold text-white">Review &amp; publish</button>
              <button type="button" onClick={() => setLeaveTo(null)} className="px-2 text-sm text-slate-500">Stay</button>
            </div>
          </div>
        </div>
      )}

      {individual ? (
        <section className={`${card} p-5`}>
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h2 className="text-base font-bold text-slate-900">Your lanes</h2>
              <p className="text-xs text-slate-500">Each lane is one route with one vehicle and one price.</p>
            </div>
            {!linkId && <button onClick={addLane} className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2 text-sm font-semibold text-white shadow-sm shadow-blue-200 hover:bg-blue-700"><Plus size={15} /> Add lane</button>}
          </div>
          {lanes.length === 0 && (
            <div className="rounded-xl border border-dashed border-slate-300 py-10 text-center text-sm text-slate-500">
              No lanes yet. Add one to start receiving quotes{!linkId && needsSetup && <>, or <Link to="/setup/lanes" className="font-semibold text-blue-600 hover:text-blue-700">add many at once</Link></>}.
            </div>
          )}
          <div className="space-y-3">
            {lanes.map((l, i) => {
              const problem = laneProblem(l);
              const locked = !!linkId; // custom mode edits prices only
              return (
                <div key={l._key ?? i} className={`space-y-3 rounded-xl border p-4 ${problem ? 'border-amber-300 bg-amber-50/70' : 'border-slate-200 bg-slate-50/40'}`}>
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold uppercase tracking-wider text-slate-400">Lane {i + 1}</span>
                    {!locked && <button title="Remove lane" onClick={() => removeLane(i)} className="rounded-lg p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600"><Trash2 size={15} /></button>}
                  </div>
                  <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                    <LaneEndFields title="From" side="origin" lane={l} locked={locked} onBusy={onBusy} onPatch={(patch) => patchLaneByKey(l._key, patch)} />
                    <LaneEndFields title="To" side="destination" lane={l} locked={locked} onBusy={onBusy} onPatch={(patch) => patchLaneByKey(l._key, patch)} />
                  </div>
                  <div className="grid grid-cols-1 items-center gap-3 sm:grid-cols-2">
                    {l.isCustomVehicle || locked
                      ? <input className={input} value={l.vehicleType} disabled />
                      : <select className={input} value={l.vehicleType} onChange={(e) => setLane(i, { vehicleType: e.target.value })}>{VEHICLES.map((v) => <option key={v}>{v}</option>)}</select>}
                    <NumField prefix="₹" value={l.price || ''} onChange={(v) => setLane(i, { price: num(v) })} />
                  </div>
                  {problem && <p className="flex items-center gap-1.5 text-xs font-medium text-amber-700"><AlertTriangle size={13} /> {problem}</p>}
                </div>
              );
            })}
          </div>
        </section>
      ) : (
        <div className="space-y-5">
          <section className={zonesFull ? 'fixed inset-0 z-[100] overflow-auto bg-white' : `${card} overflow-hidden`}>
            <div className="flex items-start justify-between gap-3 px-5 pt-5">
              <div>
                <h2 className="text-base font-bold text-slate-900">Zone rates</h2>
                <p className="mb-3 text-xs text-slate-500">Rupees per kg (max ₹100), from the row zone to the column zone.</p>
              </div>
              {origins.length > 0 && (
                <button type="button" onClick={() => setZonesFull((v) => !v)} title={zonesFull ? 'Exit full screen (Esc)' : 'Open full screen'}
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-blue-700 transition hover:bg-blue-50">
                  {zonesFull ? <><Minimize2 size={14} /> Exit full screen</> : <><Maximize2 size={14} /> Full screen</>}
                </button>
              )}
            </div>
            {origins.length === 0 ? (
              <p className="px-5 pb-6 text-sm text-slate-400">
                No zone rates yet.{' '}
                {!linkId && needsSetup && <Link to="/addprice" className="font-semibold text-blue-600 hover:text-blue-700">Set up your rates</Link>}
              </p>
            ) : (
              <>
                <PriceCutPanel linkId={linkId} cut={cut} onCut={applyCut} onReset={resetCut} />
                {!linkId && (
                  <div className="space-y-2 border-t border-slate-100 px-5 py-3">
                    <div className="flex flex-wrap items-center gap-2" role="tablist" aria-label="Weight bands">
                      <button type="button" role="tab" aria-selected={band < 0} onClick={() => setBand(-1)} className={tab(band < 0)}>
                        {slabs.length && Number.isFinite(lightestEnd) && lightestEnd > 0 ? `Below ${lightestEnd} kg` : 'All weights'}
                      </button>
                      {slabs.map((s, i) => (
                        <button key={i} type="button" role="tab" aria-selected={band === i} onClick={() => setBand(i)} className={tab(band === i)}>
                          {s.fromKg ? `${s.fromKg} kg${s.toKg ? ` to ${s.toKg} kg` : ' and above'}` : 'New band'}
                        </button>
                      ))}
                      <button type="button" onClick={addBand} className="inline-flex items-center gap-1 rounded-full px-2 py-1 text-xs font-bold text-blue-700 hover:bg-blue-50">
                        <Plus size={13} /> Weight band
                      </button>
                    </div>
                    {band >= 0 && slabs[band] && (
                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
                        <span className="font-semibold">This band starts at</span>
                        <div className="w-28"><NumField suffix="kg" value={slabs[band].fromKg} onChange={(v) => setSlabs(slabs.map((s, i) => (i === band ? { ...s, fromKg: num(v) } : s)))} /></div>
                        <span>Shipments of this weight or more pay these rates.</span>
                        <button type="button" onClick={() => removeBand(band)} className="inline-flex items-center gap-1 rounded-lg px-2 py-1 font-bold text-red-600 hover:bg-red-50"><Trash2 size={13} /> Remove band</button>
                      </div>
                    )}
                    {slabsProblem && <p className="flex items-center gap-1.5 text-xs font-medium text-amber-700"><AlertTriangle size={13} /> {slabsProblem}</p>}
                  </div>
                )}
                <div className="overflow-x-auto border-t border-slate-100">
                  <table className="w-full border-separate border-spacing-0 text-sm">
                    <thead>
                      <tr>
                        <th className="sticky left-0 z-10 bg-slate-50 px-3 py-2.5 text-left text-[10px] font-bold uppercase tracking-wider text-slate-400">From \ To</th>
                        {dests.map((d) => <th key={d} className="bg-slate-50 px-2 py-2.5 text-center text-xs font-bold text-slate-600">{d}</th>)}
                      </tr>
                    </thead>
                    <tbody>
                      {origins.map((o) => (
                        <tr key={o}>
                          <td className="sticky left-0 z-10 border-t border-slate-100 bg-white px-3 py-2 font-bold text-slate-800">{o}</td>
                          {dests.map((d) => (
                            <td key={d} className="border-t border-slate-100 p-1.5">
                              <NumField
                                key={band} step="0.01" max={ZONE_RATE_MAX} value={shown[o]?.[d] ?? ''} onChange={(val) => setCell(o, d, val)}
                                cls={`h-10 w-20 rounded-lg border text-center text-sm font-semibold tabular-nums outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 ${shown[o]?.[d] ? 'border-blue-200 bg-blue-50/60 text-slate-900' : 'border-slate-200 bg-white text-slate-500'}`}
                              />
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </section>

          <section className={`${card} px-3 pb-4 sm:px-4`}>
            <ChargesEditor rate={priceRate} onChange={setRateKey} showErrors />
          </section>

          <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-2">
            {!linkId && (
              <section className={`${card} p-5`}>
                <h2 className="mb-3 text-base font-bold text-slate-900">Pickup rules</h2>
                <div className="divide-y divide-slate-200 overflow-hidden rounded-lg border border-slate-200 dark:divide-[#1d3f5c] dark:border-[#1d3f5c]">
                  <ReversePickupToggle value={priceRate.reversePickup as boolean | undefined} onChange={(v) => setRateKey('reversePickup', v)} />
                  <PickupCutoffField value={priceRate.pickupCutoff as string | undefined} onChange={(v) => setRateKey('pickupCutoff', v)} closedDays={priceRate.closedDays as number[] | undefined} onClosedDays={(v) => setRateKey('closedDays', v)} />
                </div>
              </section>
            )}

            <section className={`${card} p-5`}>
              <h2 className="mb-3 text-base font-bold text-slate-900">Volumetric & other settings</h2>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <label className="block">
                  <span className="mb-1 block text-sm font-semibold text-slate-700">Volumetric divisor</span>
                  <NumField value={divisor} onChange={setDivisor} />
                  <span className="mt-1 block text-[11px] leading-snug text-slate-500">Length × width × height ÷ this = volumetric kg</span>
                  {divisorClash && <span className="mt-1 block text-[11px] font-semibold text-amber-700">Two different values are saved ({String(priceRate.divisor)} and {String(priceRate.kFactor)}). Retype the right one.</span>}
                </label>
                {scalar.map(([k, v]) => {
                  const meta = SCALAR_META[k] || {};
                  return (
                    <label key={k} className="block">
                      <span className="mb-1 block text-sm font-semibold text-slate-700">{humanize(k)}</span>
                      <NumField value={v as number} onChange={(x) => setCharge(k, null, x)} prefix={meta.prefix} suffix={meta.suffix} max={meta.max} />
                      {meta.hint && <span className="mt-1 block text-[11px] leading-snug text-slate-500">{meta.hint}</span>}
                    </label>
                  );
                })}
              </div>
            </section>
          </div>
        </div>
      )}

      {diff && <ReconfirmModal diff={diff.items} affectedShippers={diff.affected} saving={publishing} onConfirm={confirm} onCancel={() => { leaveAfter.current = null; setDiff(null); }} />}
    </div>
  );
};

export default RatesEditorPage;
