// src/components/KycWizardCard.tsx
// The KYC wizard's actual card UI — extracted so it can render both as a
// standalone page (TransporterKycPage.tsx, linked from the exempt-account
// nudge banner) and as a blocking overlay on top of a blurred page
// (KycGate.tsx). Presentational + self-contained data fetching; the two
// hosts differ only in what happens after a successful submit (`onComplete`).
import { useEffect, useState } from 'react';
import axios from 'axios';
import toast from 'react-hot-toast';
import { Loader2, Upload, CheckCircle2, X, FileText, XCircle, Package, Truck } from 'lucide-react';
import { API_BASE_URL } from '../config/apiConfig';
import { HOST } from '../config/host';
import LiveSelfieCapture from './LiveSelfieCapture';

axios.defaults.withCredentials = true;

const MAX_FILE_BYTES = 5 * 1024 * 1024;
const ACCEPTED_TYPES = ['image/jpeg', 'image/jpg', 'image/png', 'application/pdf'];
const ACCEPTED_ACCEPT_ATTR = '.jpg,.jpeg,.png,.pdf';
const MIN_BUSINESS_PHOTOS = 3;

// Indian RC formats: standard (e.g. MH12AB1234) or Bharat series (e.g.
// 22BH1234AB) — mirrors the backend's validateVehicleFields in
// transporterKycController.js. Client-side check is UX only; the backend is
// authoritative and re-validates on submit.
const VEHICLE_NUMBER_RE = /^[A-Z]{2}[0-9]{1,2}[A-Z]{1,3}[0-9]{4}$|^[0-9]{2}BH[0-9]{4}[A-Z]{1,2}$/;
const MAX_VEHICLE_NUMBER_LEN = 11; // longest valid plain form, see transporterModel.js's minlength/maxlength comment
const MIN_VEHICLE_NUMBER_JUDGE_LEN = 8; // don't show a red "invalid" state before they've typed enough to plausibly judge
const MAX_VEHICLE_TYPE_LEN = 30;

// App only (Fleet, 2026-12-21): the vehicle number and driver name are optional and typed freely. The auto-spaced box
// moved the cursor to the end on every key and put deleted spaces back, so a typo could not be corrected on a phone.
const IN_APP = HOST === 'app';
const plainNumber = (raw: string) => raw.toUpperCase().replace(/[^A-Z0-9]/g, '');

// Strips anything that isn't A-Z/0-9 and caps length — blocks spaces,
// symbols, and lowercase from ever landing in the stored (plain, unspaced)
// value, which is what's validated/submitted.
const sanitizeVehicleNumberInput = (raw: string): string =>
  raw.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, MAX_VEHICLE_NUMBER_LEN);

// Inserts a space at every letter<->digit boundary for display only (e.g.
// "GJ11Z7777" -> "GJ 11 Z 7777", "22BH1234AB" -> "22 BH 1234 AB") — works
// for both plate formats without hardcoding fixed segment lengths, since
// both alternate letter/digit blocks. The stored/submitted value stays the
// plain, unspaced form.
const formatVehicleNumberDisplay = (plain: string): string => {
  let out = '';
  let prevIsDigit: boolean | null = null;
  for (const ch of plain) {
    const isDigit = /[0-9]/.test(ch);
    if (prevIsDigit !== null && isDigit !== prevIsDigit) out += ' ';
    out += ch;
    prevIsDigit = isDigit;
  }
  return out;
};

type SingleDocStatus = { fileName: string; uploadedAt: string; status: string; rejectionReason: string } | null;
type PhotoGroupStatus = { fileCount: number; uploadedAt: string; status: string; rejectionReason: string } | null;

interface KycStatusResponse {
  kycStatus: string;
  // What is already on file for the primary vehicle / driver, so a re-upload does not start blank.
  vehicle?: { vehicleNumber: string; vehicleType: string } | null;
  driver?: { name: string; phone: string } | null;
  // An aggregator organisation: vehicle RC and driver DL are optional for it.
  aggregator?: boolean;
  // Business papers the company name calls for (PAN for private limited, COI for any company).
  needs?: { pan: boolean; coi: boolean; gst?: boolean; loadType?: boolean };
  documents: {
    pan?: SingleDocStatus;
    cancelledCheque?: SingleDocStatus;
    gstCertificate?: SingleDocStatus;
    coi?: SingleDocStatus;
    premisesProof?: SingleDocStatus;
    aadhaar: SingleDocStatus;
    selfie: SingleDocStatus;
    businessPhotos: PhotoGroupStatus;
    vehicleRc: SingleDocStatus;
    driverDl: SingleDocStatus;
  };
}

type SingleFileKey = 'aadhaar' | 'pan' | 'selfie' | 'cancelledCheque' | 'gstCertificate' | 'coi' | 'premisesProof' | 'vehicleRc' | 'driverDl';
const PAPER_KEYS: SingleFileKey[] = ['pan', 'cancelledCheque', 'gstCertificate', 'coi', 'premisesProof'];

interface StepDef {
  optional?: boolean;
  key: SingleFileKey | 'businessPhotos' | 'loadType';
  title: string;
  description: string;
}

const STEPS: StepDef[] = [
  { key: 'loadType', title: 'What loads do you carry?', description: 'Pick one or both.' },
  { key: 'aadhaar', title: 'Aadhaar Card', description: "Upload the company representative's Aadhaar card." },
  { key: 'pan', title: 'PAN Card', description: 'Upload the PAN card of the company (or of the owner, for a proprietorship).' },
  { key: 'selfie', title: 'Live Selfie', description: 'Take a selfie now. We match it to your Aadhaar. Gallery photos are not accepted.' },
  { key: 'businessPhotos', title: 'Business Location Photos', description: `Add at least ${MIN_BUSINESS_PHOTOS} photos of your office or warehouse, from different angles.` },
  { key: 'cancelledCheque', title: 'Cancelled Cheque', description: 'A cancelled cheque of your business bank account, with the account holder name printed on it.' },
  { key: 'gstCertificate', title: 'GST Certificate', description: 'Your GST registration certificate.' },
  { key: 'premisesProof', title: 'Rent Agreement or Ownership Proof', description: 'Rent agreement for your office or warehouse, or its ownership certificate or property tax receipt.' },
  { key: 'coi', title: 'Certificate of Incorporation', optional: true, description: 'Only if your company is registered with the Registrar of Companies.' },
  { key: 'vehicleRc', title: 'Vehicle RC', description: 'RC of one vehicle. You can add more later from your profile.' },
  { key: 'driverDl', title: 'Driver DL', description: "One driver's licence. You can add more later from your profile." },
];

// Sign-up asks only for these. Everything else is added from the profile, and appears here only to redo a rejected one.
const SIGNUP_KEYS: StepDef['key'][] = ['loadType', 'businessPhotos', 'gstCertificate'];
const DEFAULT_STEPS = STEPS.filter((s) => s.key === 'businessPhotos' || s.key === 'gstCertificate');

const LOAD_TYPES = [
  { key: 'ptl', title: 'Part load (PTL)', text: 'Many customers share one truck. Price is per kg.', Icon: Package },
  { key: 'ftl', title: 'Full truck (FTL)', text: 'One customer takes the whole truck. Price is per trip.', Icon: Truck },
];

// An aggregator sells through couriers: the vehicle and driver papers are optional for it
// (the courier can also add them on each booking).
const forAggregator = (s: StepDef): StepDef =>
  s.key === 'loadType' ? { ...s, title: 'What loads do your couriers carry?' }
  : s.key === 'vehicleRc' ? { ...s, optional: true, description: 'Only if you own a vehicle. The courier can add it on each booking.' }
  : s.key === 'driverDl' ? { ...s, optional: true, description: 'Only if you have a driver. The courier can add one on each booking.' }
  : s;

// Every account: the vehicle and driver papers are optional (a carrier can add them later from the profile).
const forBusiness = (s: StepDef): StepDef =>
  s.key === 'vehicleRc' ? { ...s, optional: true, description: 'RC of one vehicle, if you have one. You can add more later from your profile.' }
  : s.key === 'driverDl' ? { ...s, optional: true, description: "One driver's licence, if you have one. You can add more later from your profile." }
  : s;

const validateFile =(file: File): string | null => {
  if (!ACCEPTED_TYPES.includes(file.type)) return 'Only JPG, PNG, or PDF files are allowed.';
  if (file.size > MAX_FILE_BYTES) return 'File must be 5MB or smaller.';
  return null;
};

// Small reference thumbnail shown on the Live Selfie step, reminding a
// non-technical user what they're matching their face against — manages its
// own object-URL lifecycle so callers don't have to.
function AadhaarPreview({ file }: { file: File }) {
  const [url, setUrl] = useState<string | null>(null);

  useEffect(() => {
    if (!file.type.startsWith('image/')) {
      setUrl(null);
      return;
    }
    const objectUrl = URL.createObjectURL(file);
    setUrl(objectUrl);
    return () => URL.revokeObjectURL(objectUrl);
  }, [file]);

  return (
    <div className="flex items-center gap-3 bg-slate-50 border border-slate-200 rounded-xl p-3">
      {url ? (
        <img src={url} alt="Your uploaded Aadhaar card" className="w-14 h-14 object-cover rounded-lg border border-slate-200 flex-none" />
      ) : (
        <div className="w-14 h-14 rounded-lg border border-slate-200 bg-white flex items-center justify-center flex-none">
          <FileText className="text-slate-400" size={22} />
        </div>
      )}
      <p className="text-xs text-slate-500">
        Your face must match this Aadhaar.
      </p>
    </div>
  );
}

interface KycWizardCardProps {
  onComplete: () => void;
}

export default function KycWizardCard({ onComplete }: KycWizardCardProps) {
  const [stepIndex, setStepIndex] = useState(0);
  // Only the documents that need attention (missing or rejected). A brand-new account needs all five.
  const [steps, setSteps] = useState<StepDef[]>(DEFAULT_STEPS);
  const [baseSteps, setBaseSteps] = useState<StepDef[]>(DEFAULT_STEPS);
  const [loadingStatus, setLoadingStatus] = useState(true);
  // A first-time submitter sees the checklist of papers before the first step.
  const [started, setStarted] = useState(false);
  const [priorStatus, setPriorStatus] = useState<KycStatusResponse | null>(null);
  const [singleFiles, setSingleFiles] = useState<Record<SingleFileKey, File | null>>({
    aadhaar: null,
    pan: null,
    selfie: null,
    cancelledCheque: null,
    gstCertificate: null,
    coi: null,
    premisesProof: null,
    vehicleRc: null,
    driverDl: null,
  });
  const [businessPhotos, setBusinessPhotos] = useState<File[]>([]);
  const [loads, setLoads] = useState<string[]>([]);
  const [vehicleNumber, setVehicleNumber] = useState('');
  const [vehicleType, setVehicleType] = useState('');
  const [driverName, setDriverName] = useState('');
  const [driverPhone, setDriverPhone] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Fetch current status once on mount. A returning transporter is only asked for the document(s)
  // that are missing or were rejected; verified and under-review ones are left out entirely.
  useEffect(() => {
    axios
      .get<{ success: boolean } & KycStatusResponse>(`${API_BASE_URL}/api/transporter/kyc/status`)
      .then(({ data }) => {
        setPriorStatus(data);
        const base = STEPS
          .filter((s) => {
            const flag = ({ loadType: 'loadType', pan: 'pan', gstCertificate: 'gst', coi: 'coi' } as const)[s.key as 'pan'];
            if (flag && !data.needs?.[flag]) return false;
            return SIGNUP_KEYS.includes(s.key) || data.documents?.[s.key as SingleFileKey]?.status === 'rejected';
          })
          .map(data.aggregator ? forAggregator : forBusiness);
        setBaseSteps(base);
        const needed = base.filter((s) => {
          // A question, not a paper: asked together with a first submission.
          const submittedBefore = ['submitted', 'verified', 'rejected', 'exempt'].includes(data.kycStatus);
          if (s.key === 'loadType') return !submittedBefore;
          const doc = data.documents?.[s.key];
          if (doc?.status === 'rejected') return true;
          // Optional papers are asked for only while nothing at all was submitted yet.
          // Optional papers, and the business papers added later, are asked only on a first submission.
          return !doc && !((s.optional || PAPER_KEYS.includes(s.key as SingleFileKey)) && submittedBefore);
        });
        if (needed.length > 0) setSteps(needed);
        setStepIndex(0);
        // Start from what is already on file instead of blank fields.
        if (data.vehicle) {
          setVehicleNumber(sanitizeVehicleNumberInput(data.vehicle.vehicleNumber || ''));
          setVehicleType((data.vehicle.vehicleType || '').slice(0, MAX_VEHICLE_TYPE_LEN));
        }
        if (data.driver) {
          setDriverName(data.driver.name || '');
          setDriverPhone(data.driver.phone || '');
        }
      })
      .catch(() => {
        // No prior status (brand-new account) — all five steps, starting at the first.
      })
      .finally(() => setLoadingStatus(false));
  }, []);

  const step = steps[stepIndex];
  const partial = steps.length < baseSteps.length;
  const priorDoc = step.key === 'loadType' ? null : priorStatus?.documents[step.key] ?? null;
  const rejectedReason = priorDoc?.status === 'rejected' ? priorDoc.rejectionReason : null;
  const alreadyVerified = priorDoc?.status === 'verified';

  const handleSingleFileChange = (key: SingleFileKey, fileList: FileList | null) => {
    const file = fileList?.[0] || null;
    if (file) {
      const error = validateFile(file);
      if (error) {
        toast.error(error);
        return;
      }
    }
    setSingleFiles((prev) => ({ ...prev, [key]: file }));
  };

  const handleAddBusinessPhotos = (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    const validFiles: File[] = [];
    for (const file of Array.from(fileList)) {
      const error = validateFile(file);
      if (error) {
        toast.error(`${file.name}: ${error}`);
        continue;
      }
      validFiles.push(file);
    }
    if (validFiles.length > 0) {
      setBusinessPhotos((prev) => [...prev, ...validFiles]);
    }
  };

  const removeBusinessPhoto = (index: number) => {
    setBusinessPhotos((prev) => prev.filter((_, i) => i !== index));
  };

  const canAdvance = (): boolean => {
    if (step.key === 'loadType') {
      if (!loads.length) toast.error('Please pick part load, full truck or both.');
      return loads.length > 0;
    }
    if (step.key === 'businessPhotos') {
      if (!alreadyVerified && businessPhotos.length < MIN_BUSINESS_PHOTOS) {
        toast.error(`Please upload at least ${MIN_BUSINESS_PHOTOS} photos (${businessPhotos.length} selected).`);
        return false;
      }
      return true;
    }

    // A document an admin has already verified never needs re-picking — the
    // backend leaves it untouched when it's omitted from the submission.
    // An optional paper can be skipped; one that is picked still needs its details below.
    if (step.optional && !singleFiles[step.key]) return true;
    if (!alreadyVerified && !singleFiles[step.key]) {
      toast.error(`Please upload the ${step.title.toLowerCase()}.`);
      return false;
    }
    if (step.key === 'vehicleRc' && !IN_APP) {
      const normalized = vehicleNumber.trim().toUpperCase().replace(/[\s-]/g, '');
      if (!normalized) {
        toast.error('Please enter the vehicle number.');
        return false;
      }
      if (!VEHICLE_NUMBER_RE.test(normalized)) {
        toast.error('Enter a valid vehicle registration number (e.g., MH12AB1234).');
        return false;
      }
    }
    if (step.key === 'driverDl' && !IN_APP && !driverName.trim()) {
      toast.error("Please enter the driver's name.");
      return false;
    }
    return true;
  };

  // An optional step with nothing entered: the button says Skip.
  const skipping = !!step.optional && (step.key === 'vehicleRc' ? !singleFiles.vehicleRc && !vehicleNumber.trim() : step.key === 'driverDl' ? !singleFiles.driverDl && !driverName.trim() : step.key !== 'loadType' && step.key !== 'businessPhotos' && !singleFiles[step.key]);

  // App: an optional step can always be skipped, whatever was typed or picked on it.
  const skipStep = () => {
    const key = step.key as SingleFileKey;
    setSingleFiles((prev) => ({ ...prev, [key]: null }));
    if (key === 'vehicleRc') { setVehicleNumber(''); setVehicleType(''); }
    if (key === 'driverDl') { setDriverName(''); setDriverPhone(''); }
    if (stepIndex < steps.length - 1) setStepIndex((i) => i + 1);
    else setSubmitAfterSkip(true); // submit once the cleared fields are in state
  };
  const [submitAfterSkip, setSubmitAfterSkip] = useState(false);
  useEffect(() => {
    if (!submitAfterSkip) return;
    setSubmitAfterSkip(false);
    void handleSubmit();
  });
  const numberLooksWrong = IN_APP && step.key === 'vehicleRc' && !!vehicleNumber.trim() && !VEHICLE_NUMBER_RE.test(plainNumber(vehicleNumber));

  const handleNext = () => {
    if (!canAdvance()) return;
    if (stepIndex < steps.length - 1) {
      setStepIndex((i) => i + 1);
    } else {
      handleSubmit();
    }
  };

  const handleBack = () => {
    if (stepIndex > 0) setStepIndex((i) => i - 1);
  };

  const handleSubmit = async () => {
    if (!canAdvance()) return;
    setSubmitting(true);
    try {
      const formData = new FormData();
      if (loads.length) formData.append('loadTypes', loads.join(','));
      // Only send files actually picked — appending a null would post the
      // literal string "null" and the backend would treat it as an upload.
      if (singleFiles.aadhaar) formData.append('aadhaar', singleFiles.aadhaar);
      if (singleFiles.selfie) formData.append('selfie', singleFiles.selfie);
      PAPER_KEYS.forEach((k) => { const f = singleFiles[k]; if (f) formData.append(k, f); });
      businessPhotos.forEach((file) => formData.append('businessPhotos', file));
      if (singleFiles.vehicleRc) formData.append('vehicleRc', singleFiles.vehicleRc);
      if (singleFiles.driverDl) formData.append('driverDl', singleFiles.driverDl);
      // Vehicle / driver details travel only with the RC / DL they belong to.
      if (steps.some((s) => s.key === 'vehicleRc' && (!s.optional || singleFiles.vehicleRc))) {
        const number = IN_APP ? plainNumber(vehicleNumber) : vehicleNumber.trim().toUpperCase().replace(/[\s-]/g, '');
        // App: a number that is not a real plate is left out (the hint says so); our team reads it from the RC.
        if (!IN_APP || VEHICLE_NUMBER_RE.test(number)) formData.append('vehicleNumber', number);
        formData.append('vehicleType', vehicleType);
      }
      if (steps.some((s) => s.key === 'driverDl' && (!s.optional || singleFiles.driverDl))) {
        formData.append('driverName', driverName);
        formData.append('driverPhone', driverPhone);
      }

      const { data } = await axios.post(`${API_BASE_URL}/api/transporter/kyc/submit`, formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });

      if (data.success) {
        toast.success('KYC documents submitted!');
        onComplete();
      } else {
        toast.error(data.message || 'Submission failed.');
      }
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Submission failed.');
    } finally {
      setSubmitting(false);
    }
  };

  if (loadingStatus) {
    return (
      <div className="max-w-lg w-full mx-auto p-6 bg-white rounded-2xl shadow-lg border border-slate-200/60 text-center text-gray-600">
        Loading...
      </div>
    );
  }

  if (!started && !partial) {
    const required = steps.filter((s) => !s.optional);
    const optional = steps.filter((s) => s.optional);
    const row = (s: StepDef) => <li key={s.key} className="flex items-center gap-2 text-sm text-slate-700"><CheckCircle2 className="text-slate-300 flex-none" size={16} />{s.title.replace(/\s*\(optional\)$/i, '')}</li>;
    return (
      <div className="max-w-lg w-full mx-auto p-6 bg-white rounded-2xl shadow-lg border border-slate-200/60 space-y-4">
        <h2 className="text-lg font-bold text-slate-800">Keep these ready</h2>
        <div>
          <p className="text-xs font-bold uppercase tracking-wide text-slate-500 mb-1.5">Required</p>
          <ul className="space-y-1.5">{required.map(row)}</ul>
        </div>
        {optional.length > 0 && (
          <div>
            <p className="text-xs font-bold uppercase tracking-wide text-slate-500 mb-1.5">Optional</p>
            <ul className="space-y-1.5">{optional.map(row)}</ul>
          </div>
        )}
        <button type="button" onClick={() => setStarted(true)} className="w-full py-2.5 bg-blue-600 hover:bg-blue-700 text-white font-semibold rounded-xl transition-colors">
          Start
        </button>
      </div>
    );
  }

  return (
    <div className={`${step.key === 'selfie' ? 'max-w-3xl' : 'max-w-lg'} w-full mx-auto p-6 bg-white rounded-2xl shadow-lg border border-slate-200/60 space-y-4`}>
      <div>
        <h2 className="text-lg font-bold text-slate-800">{partial ? 'Re-upload Your Documents' : 'Complete Your KYC'}</h2>
        <p className="text-sm text-slate-500">Step {stepIndex + 1} of {steps.length}</p>
        {partial && (
          <p className="mt-1 text-xs text-slate-400">
            {steps.length} document{steps.length === 1 ? '' : 's'} need{steps.length === 1 ? 's' : ''} to be uploaded again. The rest are already verified or under review.
          </p>
        )}
      </div>

      {/* Progress indicator */}
      <div className="flex gap-1.5">
        {steps.map((s, i) => (
          <div
            key={s.key}
            className={`h-1.5 flex-1 rounded-full ${i <= stepIndex ? 'bg-blue-600' : 'bg-slate-200'}`}
          />
        ))}
      </div>

      <div>
        <h3 className="font-bold text-slate-800">{step.title.replace(/\s*\(optional\)$/i, '')}{step.optional ? ' (OPTIONAL)' : ''}</h3>
        <p className="text-sm text-slate-500 mt-1">{step.description}</p>
        {rejectedReason && (
          <p className="text-sm text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2 mt-2">
            Rejected: {rejectedReason} — please re-upload.
          </p>
        )}
      </div>

      {(step.key === 'vehicleRc') && (
        <div className="grid grid-cols-2 gap-3">
          <div className="relative">
            <input
              value={IN_APP ? vehicleNumber : formatVehicleNumberDisplay(vehicleNumber)}
              onChange={(e) => setVehicleNumber(IN_APP ? e.target.value.slice(0, 20) : sanitizeVehicleNumberInput(e.target.value))}
              placeholder={IN_APP ? 'Number (optional)' : 'e.g., GJ 11 Z 7777'}
              inputMode="text"
              autoCapitalize="characters"
              className="w-full px-3 py-2.5 pr-9 border border-slate-300 rounded-lg bg-slate-50 text-slate-800 uppercase tracking-wide focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
            {vehicleNumber.length > 0 && (
              VEHICLE_NUMBER_RE.test(IN_APP ? plainNumber(vehicleNumber) : vehicleNumber) ? (
                <CheckCircle2 className="absolute right-2.5 top-1/2 -translate-y-1/2 text-green-600" size={18} />
              ) : !IN_APP && vehicleNumber.length >= MIN_VEHICLE_NUMBER_JUDGE_LEN ? (
                <XCircle className="absolute right-2.5 top-1/2 -translate-y-1/2 text-red-500" size={18} />
              ) : null
            )}
          </div>
          <input
            value={vehicleType}
            onChange={(e) => setVehicleType(e.target.value)}
            placeholder="Vehicle type (optional)"
            maxLength={MAX_VEHICLE_TYPE_LEN}
            className="px-3 py-2.5 border border-slate-300 rounded-lg bg-slate-50 text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>
      )}

      {numberLooksWrong && (
        <p className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
          This doesn't look like a vehicle number (like MH12AB1234). Correct it, or carry on: it will be left out and our team reads it from your RC.
        </p>
      )}

      {(step.key === 'driverDl') && (
        <div className="grid grid-cols-2 gap-3">
          <input
            value={driverName}
            onChange={(e) => setDriverName(e.target.value)}
            placeholder={IN_APP ? 'Driver name (optional)' : 'Driver name'}
            className="px-3 py-2.5 border border-slate-300 rounded-lg bg-slate-50 text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
          <input
            value={driverPhone}
            onChange={(e) => setDriverPhone(e.target.value)}
            placeholder="Driver phone (optional)"
            className="px-3 py-2.5 border border-slate-300 rounded-lg bg-slate-50 text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>
      )}

      {step.key === 'loadType' ? (
        <div className="grid grid-cols-2 gap-3">
          {LOAD_TYPES.map(({ key, title, text, Icon }) => {
            const on = loads.includes(key);
            return (
              <button key={key} type="button" aria-pressed={on}
                onClick={() => setLoads((prev) => (on ? prev.filter((x) => x !== key) : [...prev, key]))}
                className={`relative flex flex-col items-center gap-2 rounded-xl border-2 p-4 text-center transition-colors ${on ? 'border-blue-600 bg-blue-50' : 'border-slate-200 hover:border-blue-400'}`}>
                {on && <CheckCircle2 className="absolute right-2 top-2 text-blue-600" size={18} />}
                <Icon className={on ? 'text-blue-600' : 'text-slate-400'} size={30} />
                <span className="text-sm font-bold text-slate-800">{title}</span>
                <span className="text-xs text-slate-500">{text}</span>
              </button>
            );
          })}
        </div>
      ) : step.key === 'selfie' ? (
        <div className="grid gap-3 md:grid-cols-2 md:items-start">
          {singleFiles.aadhaar && <AadhaarPreview file={singleFiles.aadhaar} />}
          <LiveSelfieCapture
            capturedFile={singleFiles.selfie}
            onCapture={(file) => setSingleFiles((prev) => ({ ...prev, selfie: file }))}
            onRetake={() => setSingleFiles((prev) => ({ ...prev, selfie: null }))}
          />
        </div>
      ) : step.key === 'businessPhotos' ? (
        <div className="space-y-3">
          <label className="flex flex-col items-center justify-center gap-2 border-2 border-dashed border-slate-300 rounded-xl py-8 px-4 cursor-pointer hover:border-blue-400 transition-colors">
            <input
              type="file"
              accept={ACCEPTED_ACCEPT_ATTR}
              capture="environment"
              multiple
              className="hidden"
              onChange={(e) => {
                handleAddBusinessPhotos(e.target.files);
                e.target.value = '';
              }}
            />
            <Upload className="text-slate-400" size={28} />
            <span className="text-sm text-slate-500">
              Tap to add photos (JPG, PNG, or PDF — max 5MB each)
            </span>
            <span className="text-xs font-medium text-slate-400">
              {businessPhotos.length} of at least {MIN_BUSINESS_PHOTOS} added
            </span>
          </label>

          {businessPhotos.length > 0 && (
            <ul className="space-y-1.5">
              {businessPhotos.map((file, i) => (
                <li key={`${file.name}-${i}`} className="flex items-center justify-between gap-2 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2">
                  <span className="flex items-center gap-2 text-sm text-slate-700 truncate">
                    <CheckCircle2 className="text-green-600 flex-none" size={16} />
                    <span className="truncate">{file.name}</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => removeBusinessPhoto(i)}
                    className="text-slate-400 hover:text-red-600 flex-none"
                    aria-label={`Remove ${file.name}`}
                  >
                    <X size={16} />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : (
        <label className="flex flex-col items-center justify-center gap-2 border-2 border-dashed border-slate-300 rounded-xl py-8 px-4 cursor-pointer hover:border-blue-400 transition-colors">
          <input
            type="file"
            accept={ACCEPTED_ACCEPT_ATTR}
            className="hidden"
            onChange={(e) => handleSingleFileChange(step.key as SingleFileKey, e.target.files)}
          />
          {singleFiles[step.key as SingleFileKey] ? (
            <>
              <CheckCircle2 className="text-green-600" size={28} />
              <span className="text-sm font-medium text-slate-700">{singleFiles[step.key as SingleFileKey]?.name}</span>
              <span className="text-xs text-slate-400">Tap to replace</span>
            </>
          ) : (
            <>
              <Upload className="text-slate-400" size={28} />
              <span className="text-sm text-slate-500">Tap to upload (JPG, PNG, or PDF — max 5MB)</span>
            </>
          )}
        </label>
      )}

      <div className="flex gap-3">
        {stepIndex > 0 && (
          <button
            type="button"
            onClick={handleBack}
            disabled={submitting}
            className="flex-1 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold rounded-xl transition-colors disabled:opacity-50"
          >
            Back
          </button>
        )}
        <button
          type="button"
          onClick={handleNext}
          disabled={submitting}
          className="flex-1 inline-flex items-center justify-center gap-2 py-2.5 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-xl shadow-md shadow-blue-500/20 transition-all disabled:opacity-50"
        >
          {submitting ? (
            <><Loader2 className="animate-spin" size={18} /> Submitting...</>
          ) : skipping ? 'Skip' : stepIndex < steps.length - 1 ? 'Next' : 'Submit'}
        </button>
      </div>
      {IN_APP && step.optional && !skipping && (
        <button type="button" onClick={skipStep} disabled={submitting} className="w-full py-2 text-sm font-semibold text-slate-500 disabled:opacity-50">
          Skip this step
        </button>
      )}
    </div>
  );
}
