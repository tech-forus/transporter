import React, { useState, useEffect, useRef, useCallback, useMemo, ChangeEvent, FormEvent } from 'react';
import { getStoredReferral, getStoredTransporterReferral } from '../utils/referral';
import toast from 'react-hot-toast';
import { useNavigate } from 'react-router-dom';
import axios from 'axios';
import Cookies from 'js-cookie';
import * as XLSX from 'xlsx';
import { motion, AnimatePresence } from 'framer-motion';
import { API_BASE_URL } from '../config/apiConfig';
import {
  Truck, Hash, Loader2, ArrowLeft, ArrowRight,
  CheckCircle, CheckCircle2, Building, Phone, Mail, KeyRound, 
  Eye, EyeOff, AlertTriangle, XCircle,
  Network, ChevronDown, Check, User
} from 'lucide-react';
import WhatsAppIcon from '../components/icons/WhatsAppIcon';
import { NETWORK_OPTIONS } from '../utils/transporterLogo';
import { useGSTLookup } from '../hooks/useGSTLookup';
import { useReportIframeHeight } from '../hooks/useReportIframeHeight';
import { GSTConflictPanel } from '../components/GSTConflictPanel';
import { useAuth } from '../hooks/useAuth';
import { TermsModal } from '../components/TermsModal';
import IndividualLaneRatesStep, { type LaneRate } from '../components/IndividualLaneRatesStep';
import AddressLocationPicker, { type AddressLocationValue } from '../components/AddressLocationPicker';
import { geocodeAddress } from '../services/geoApi';
import { IS_WEB } from '../config/host';
import OfficeAddressField from '../components/OfficeAddressField';
import { useModalIframePin } from '../hooks/useModalIframePin';
import { clearPricingDraft } from '../utils/pricingDraft';
import { resolveOriginPincode, readWorkbookRows } from '../lib/clientExcelParser';
import { parsePincodePriceRows } from '../lib/pincodePriceSheet';
import { GoogleLogin, type CredentialResponse } from '@react-oauth/google';

// --- Type Definitions for State ---
interface IFormData {
  companyName: string;
  // Single merged "Company Contact Name" field shown on Step 1. firstName/
  // lastName are still carried separately below because the backend
  // (transporterAuth controller / transporter model) expects them as two
  // distinct fields — they're derived from companyContactName at submit
  // time (split on the first space) rather than being typed directly.
  companyContactName: string;
  firstName: string;
  lastName: string;
  // Individual/owner-operator only — replaces the "Logistics Network" field
  // for this account type (an individual isn't part of a franchise network,
  // they just have a name for their one-truck operation).
  transporterName: string;
  phone: string;
  whatsapp: string;
  email: string;
  password: string;
  gstNo: string;
  address: string;
  stateName: string;
  pincode: string;
  experience: string;
  officeStart: string;
  officeEnd: string;
  deliveryMode: string;
  zoneCount: number;
  trackingLink: string;
  websiteLink: string;
  maxLoading: string;
  numTrucks: string;
  turnover: string;
  customerNetwork: string;
  pincodesServedRange: string;
  // Logistics network(s) / franchise umbrella(s) this transporter operates
  // under — tick-wise multi-select, a transporter can belong to more than
  // one at once. (display-only badge/logo). ['independent'] = default.
  // 'other' present anywhere in the list = networkOther applies.
  networks: string[];
  networkOther: string;
  // Employee Details sub-section (Step 1) — the on-ground employee/contact
  // person for this office, distinct from the company-level contact above.
  employeeName: string;
  employeePhone: string;
  employeeAddress: string;
  // Structured office/pickup location from the mandatory "Confirm Your
  // Office Location" gate (AddressLocationPicker) shown right before the
  // real submit fires — independent of the plain address/stateName/pincode
  // above (which stay driven by GST lookup / manual entry for Business).
  // lat/lng/placeId are kept as strings (not number|null) so this interface
  // stays homogeneous with submitTransporterData's generic
  // Object.entries(...).forEach(([key, value]) => append(key, String(value)))
  // loop — an empty string round-trips through String() cleanly, whereas a
  // bare `null` would serialize as the literal string "null".
  flatNumber: string;
  buildingName: string;
  area: string;
  landmark: string;
  city: string;
  formattedAddress: string;
  lat: string;
  lng: string;
  placeId: string;
}

type FormErrors = Partial<Record<keyof IFormData | 'zones', string>>;

// RFC 5321 address limit; format rule matches the backend's validateEmail.
const EMAIL_MAX = 254;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i;

// --- Reusable UI Components (with enhancements) ---


/**
 * A highly reusable input field with integrated icon, label, and error display.
 */
interface InputFieldProps extends React.InputHTMLAttributes<HTMLInputElement> {
  id: keyof IFormData | string;
  label: string;
  icon: React.ReactNode;
  error?: string;
}
const InputField: React.FC<InputFieldProps> = ({ id, label, icon, error, required = false, ...props }) => {
  const [showPassword, setShowPassword] = useState(false);
  const isPassword = props.type === 'password';
  const inputType = isPassword ? (showPassword ? 'text' : 'password') : props.type;

  return (
    <div className="w-full">
      <label htmlFor={id} className="block text-[13px] font-medium text-stone-600 dark:text-[#8fb0cf] mb-1.5">
        {label}
      </label>
      <div className="relative">
        <span className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-stone-400 dark:text-[#6f93b8] pointer-events-none flex items-center justify-center">
          {icon}
        </span>
        <input
          id={id}
          {...props}
          type={inputType}
          placeholder={props.placeholder ?? ""}
          required={required}
          className={`w-full h-[38px] pl-9 ${isPassword ? 'pr-9' : 'pr-3'} border rounded-lg text-[13px] transition-colors duration-150
            bg-white dark:bg-[#0d2438] text-slate-900 dark:text-white placeholder:text-stone-400 dark:text-[#6f93b8]
            focus:outline-none focus:ring-2 focus:ring-amber-400/40 focus:border-amber-400
            ${error ? 'border-red-400 ring-1 ring-red-400/30' : 'border-stone-200 dark:border-[#1d3f5c]'}
            disabled:bg-stone-50 dark:bg-[#08141f] disabled:text-stone-400 dark:text-[#6f93b8]`}
          aria-invalid={!!error}
          aria-describedby={error ? `${id}-error` : undefined}
        />
        {isPassword && (
          <button
            type="button"
            onClick={() => setShowPassword(!showPassword)}
            className="absolute right-3 top-1/2 -translate-y-1/2 text-stone-400 dark:text-[#6f93b8] hover:text-stone-600 dark:text-[#8fb0cf] focus:outline-none flex items-center justify-center transition-colors duration-200"
          >
            {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
          </button>
        )}
      </div>
      <AnimatePresence>
        {error && (
          <motion.p
            id={`${id}-error`}
            className="mt-1.5 text-xs text-red-600"
            initial={{ opacity: 0, y: -5 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -5 }}
          >
            {error}
          </motion.p>
        )}
      </AnimatePresence>
    </div>
  );
};



/**
 * Tick-wise multi-select for logistics networks — a transporter can be a
 * franchise partner of more than one network at once, so this replaces the
 * old single-pick dropdown with a checkbox list in the same dropdown shell.
 */
interface NetworkMultiSelectProps {
  id: string;
  label: string;
  icon: React.ReactNode;
  options: { value: string; label: string }[];
  value: string[];
  onChange: (next: string[]) => void;
  error?: string;
  disabled?: boolean;
  required?: boolean;
}
const NetworkMultiSelect: React.FC<NetworkMultiSelectProps> = ({ id, label, icon, options, value, onChange, error, disabled = false }) => {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onClickOutside = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onClickOutside);
    return () => document.removeEventListener('mousedown', onClickOutside);
  }, []);

  const toggle = (optValue: string) => {
    if (disabled) return;
    // "Independent" can now be ticked alongside actual network picks — no
    // longer mutually exclusive, just a regular checkbox like the rest.
    const wasChecked = value.includes(optValue);
    const next = wasChecked
      ? value.filter(v => v !== optValue)
      : [...value, optValue];
    onChange(next.length > 0 ? next : ['independent']);
    // Selecting "Other (specify)" closes the dropdown immediately so the
    // Network Name text field beneath it is revealed right away, instead of
    // requiring a separate click-outside to dismiss the list first.
    if (optValue === 'other' && !wasChecked) setOpen(false);
  };

  // Rendered only for aggregators, whose options exclude "independent": an
  // empty box must read as empty, not as a choice they cannot make.
  const picked = options.filter(o => value.includes(o.value)).map(o => o.label);
  const summary = picked.length ? picked.join(', ') : 'Select the couriers you sell';

  return (
    <div className="w-full relative" ref={rootRef}>
      <label htmlFor={id} className="block text-[13px] font-medium text-stone-600 dark:text-[#8fb0cf] mb-1.5">
        {label}
      </label>
      <button
        type="button"
        id={id}
        disabled={disabled}
        onClick={() => !disabled && setOpen(o => !o)}
        className={`w-full h-[38px] pl-9 pr-9 border rounded-lg text-[13px] text-left transition-colors duration-150
          bg-white dark:bg-[#0d2438] text-slate-900 dark:text-white relative
          focus:outline-none focus:ring-2 focus:ring-amber-400/40 focus:border-amber-400
          disabled:bg-stone-50 dark:bg-[#08141f] disabled:text-stone-400 dark:text-[#6f93b8] disabled:cursor-not-allowed
          ${error ? 'border-red-400 ring-1 ring-red-400/30' : 'border-stone-200 dark:border-[#1d3f5c]'}`}
      >
        <span className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-stone-400 dark:text-[#6f93b8] pointer-events-none">
          {icon}
        </span>
        <span className="truncate block">{summary}</span>
        <span className="absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none">
          <ChevronDown size={16} className="text-stone-400 dark:text-[#6f93b8]" />
        </span>
      </button>
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: -5 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -5 }}
            className="absolute z-20 mt-1 w-full max-h-64 overflow-y-auto bg-white dark:bg-[#0d2438] border border-stone-200 dark:border-[#1d3f5c] rounded-lg shadow-lg py-1"
          >
            {options.map(opt => {
              const checked = value.includes(opt.value);
              return (
                <label
                  key={opt.value}
                  className="flex items-center gap-2 px-3 py-2 text-[13px] text-slate-700 dark:text-[#8fb0cf] hover:bg-amber-50 cursor-pointer"
                >
                  <span className={`w-4 h-4 flex items-center justify-center rounded border ${checked ? 'bg-amber-500 border-amber-500' : 'border-stone-300 dark:border-[#1d3f5c]'}`}>
                    {checked && <Check size={12} className="text-white" />}
                  </span>
                  <input
                    type="checkbox"
                    className="sr-only"
                    checked={checked}
                    onChange={() => toggle(opt.value)}
                  />
                  {opt.label}
                </label>
              );
            })}
          </motion.div>
        )}
      </AnimatePresence>
      <AnimatePresence>
        {error && <motion.p className="mt-1.5 text-xs text-red-600" initial={{ opacity: 0, y: -5 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -5 }}>{error}</motion.p>}
      </AnimatePresence>
    </div>
  );
};


// --- GST Validation Helper (MOD-36 Checksum from main frontend) ---
// True while what's typed so far can still become a valid GSTIN (2 digits, 5 letters, 4 digits, letter, 1-9/A-Z, Z, letter/digit).
const GSTIN_SLOTS = [/\d/, /\d/, /[A-Z]/, /[A-Z]/, /[A-Z]/, /[A-Z]/, /[A-Z]/, /\d/, /\d/, /\d/, /\d/, /[A-Z]/, /[1-9A-Z]/, /Z/, /[0-9A-Z]/];
const isGstinPrefix = (gst: string): boolean => [...gst].every((ch, i) => GSTIN_SLOTS[i]?.test(ch));

const validateGST = (gst: string): string => {
  if (!gst) return 'GST number is required';
  const gstUpper = gst.toUpperCase().replace(/\s+/g, '');
  if (gstUpper.length !== 15) return 'GST must be exactly 15 characters';
  if (!/^[A-Z0-9]+$/.test(gstUpper)) return 'GST can only contain letters (A-Z) and digits (0-9)';

  const stateCode = gstUpper.substring(0, 2);
  const validStateCodes = new Set([
    '01', '02', '03', '04', '05', '06', '07', '08', '09', '10',
    '11', '12', '13', '14', '15', '16', '17', '18', '19', '20',
    '21', '22', '23', '24', '25', '26', '27', '28', '29', '30',
    '31', '32', '33', '34', '35', '36', '37', '38', '97', '99'
  ]);
  if (!validStateCodes.has(stateCode)) {
    return 'Invalid state code in GST (must be between 01 and 38, 97, or 99)';
  }

  const panPart = gstUpper.substring(2, 12);
  if (!/^[A-Z]{5}[0-9]{4}[A-Z]$/.test(panPart)) {
    return 'Invalid PAN format in GST (positions 3–12 must be AAAAA9999A)';
  }

  const entityCode = gstUpper.charAt(12);
  if (!/^[1-9A-Z]$/.test(entityCode)) {
    return 'Entity code (position 13) must be a number (1-9) or letter (A-Z)';
  }

  const defaultChar = gstUpper.charAt(13);
  if (defaultChar !== 'Z') {
    return 'Character at position 14 must be Z';
  }

  const checksumChar = gstUpper.charAt(14);
  if (!/^[0-9A-Z]$/.test(checksumChar)) {
    return 'Invalid checksum digit (must be 0–9 or A–Z)';
  }

  const charset = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  let sum = 0;
  for (let i = 0; i < 14; i++) {
    const ch = gstUpper.charAt(i);
    const charValue = charset.indexOf(ch);
    if (charValue === -1) return 'GST contains invalid character';
    const weight = (i % 2 === 0) ? 1 : 2;
    const product = charValue * weight;
    const quotient = Math.floor(product / 36);
    const remainder = product % 36;
    sum += quotient + remainder;
  }

  const checksumValue = (36 - (sum % 36)) % 36;
  const expectedChecksum = charset.charAt(checksumValue);
  if (checksumChar !== expectedChecksum) {
    return `GST checksum digit is invalid (expected ${expectedChecksum}, got ${checksumChar})`;
  }

  return '';
};

// --- Pincode Prefix to State Database Lookup (Offline Fallback) ---
const getIndianStateByPincode = (pincode: string): { state: string; city: string } | null => {
  if (!/^\d{6}$/.test(pincode)) return null;
  const prefix2 = parseInt(pincode.substring(0, 2), 10);
  const prefix3 = parseInt(pincode.substring(0, 3), 10);

  if (prefix2 === 11) return { state: "DELHI", city: "New Delhi" };
  if (prefix2 === 12 || prefix2 === 13) return { state: "HARYANA", city: "Gurugram" };
  if (prefix2 === 14 || prefix2 === 15) return { state: "PUNJAB", city: "Ludhiana" };
  if (prefix2 === 16) return { state: "CHANDIGARH", city: "Chandigarh" };
  if (prefix2 === 17) return { state: "HIMACHAL PRADESH", city: "Shimla" };
  if (prefix2 === 18 || prefix2 === 19) return { state: "JAMMU & KASHMIR", city: "Srinagar" };
  if (prefix3 >= 248 && prefix3 <= 263) return { state: "UTTARAKHAND", city: "Dehradun" };
  if (prefix2 >= 20 && prefix2 <= 28) return { state: "UTTAR PRADESH", city: "Noida" };
  if (prefix2 >= 30 && prefix2 <= 34) return { state: "RAJASTHAN", city: "Jaipur" };
  if (prefix2 >= 36 && prefix2 <= 39) return { state: "GUJARAT", city: "Ahmedabad" };
  if (prefix2 >= 40 && prefix2 <= 44) return { state: "MAHARASHTRA", city: "Mumbai" };
  if (prefix2 >= 45 && prefix2 <= 48) return { state: "MADHYA PRADESH", city: "Bhopal" };
  if (prefix2 === 49) return { state: "CHHATTISGARH", city: "Raipur" };
  if (prefix2 >= 50 && prefix2 <= 53) {
    if (prefix2 === 50) return { state: "TELANGANA", city: "Hyderabad" };
    return { state: "ANDHRA PRADESH", city: "Visakhapatnam" };
  }
  if (prefix2 >= 56 && prefix2 <= 59) return { state: "KARNATAKA", city: "Bengaluru" };
  if (prefix2 >= 60 && prefix2 <= 64) return { state: "TAMIL NADU", city: "Chennai" };
  if (prefix2 >= 67 && prefix2 <= 69) return { state: "KERALA", city: "Kochi" };
  if (prefix3 === 737) return { state: "SIKKIM", city: "Gangtok" };
  if (prefix2 >= 70 && prefix2 <= 74) return { state: "WEST BENGAL", city: "Kolkata" };
  if (prefix2 >= 75 && prefix2 <= 77) return { state: "ODISHA", city: "Bhubaneswar" };
  if (prefix3 >= 790 && prefix3 <= 792) return { state: "ARUNACHAL PRADESH", city: "Itanagar" };
  if (prefix3 === 793 || prefix3 === 794) return { state: "MEGHALAYA", city: "Shillong" };
  if (prefix3 === 795) return { state: "MANIPUR", city: "Imphal" };
  if (prefix3 === 796) return { state: "MIZORAM", city: "Aizawl" };
  if (prefix3 === 797 || prefix3 === 798) return { state: "NAGALAND", city: "Kohima" };
  if (prefix3 === 799) return { state: "TRIPURA", city: "Agartala" };
  if (prefix2 === 78) return { state: "ASSAM", city: "Guwahati" };
  if (prefix2 >= 80 && prefix2 <= 85) {
    if (prefix2 >= 81 && prefix2 <= 83) return { state: "JHARKHAND", city: "Ranchi" };
    return { state: "BIHAR", city: "Patna" };
  }
  return null;
};

// --- Main Page Component ---
export default function SignUpPage() {
  const { user, signupWithGoogle } = useAuth();
  const isUttamGoyal = useMemo(() => {
    if (!user) return false;
    const customer = (user as any)?.customer || (user as any);
    const first = (customer?.firstName || '').trim().toLowerCase();
    const last = (customer?.lastName || '').trim().toLowerCase();
    return (first === 'uttam' && last === 'goyal') || (first === 'abhudaya' && last === 'singh');
  }, [user]);

  // State Management
  const [formData, setFormData] = useState<IFormData>(() => {
    // Restore the user's own Page 1 entries when resuming manual OR the AI upload step
    // (Back from /addprice reloads the iframe in ai_upload; starting blank there wiped the
    // saved form and AddPrice's Save then failed with "signup details were lost").
    // Never pre-populate with AI data when the user selects Manual explicitly.
    const mode = localStorage.getItem('transporter_onboarding_mode');
    const isNewSession = new URLSearchParams(window.location.search).get('new_session') === '1';

    if (mode && !isNewSession) {
      const saved = localStorage.getItem('transporter_onboarding_form_data');
      if (saved) {
        try {
          const parsedSaved = JSON.parse(saved);
          // Migrate a draft persisted before `network` (single string) became
          // `networks` (string[]) — otherwise a resumed draft loses its
          // network pick and the multi-select renders empty.
          if (typeof (parsedSaved as any).network === 'string' && !Array.isArray(parsedSaved.networks)) {
            parsedSaved.networks = [(parsedSaved as any).network || 'independent'];
            delete (parsedSaved as any).network;
          }
          return parsedSaved;
        } catch (e) { }
      }
    }
    return {
      companyName: '', companyContactName: '', firstName: '', lastName: '', transporterName: '', phone: '', whatsapp: '', email: '', password: '', gstNo: '', address: '',
      stateName: '', pincode: '', experience: '', officeStart: '09:00',
      officeEnd: '18:00', deliveryMode: 'Road', zoneCount: 0,
      trackingLink: '', websiteLink: '', maxLoading: '', numTrucks: '', turnover: '', customerNetwork: '', pincodesServedRange: '',
      networks: ['independent'], networkOther: '',
      employeeName: '', employeePhone: '', employeeAddress: '',
      flatNumber: '', buildingName: '', area: '', landmark: '', city: '',
      formattedAddress: '', lat: '', lng: '', placeId: '',
    };
  });

  const [errors, setErrors] = useState<FormErrors>({});
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const [file] = useState<File | null>(null);
  const [uploadedService, setUploadedService] = useState<{ pincode: number; isOda: boolean; zone: string }[]>([]);
  const [, setIsParsingFile] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  // Step 1's pre-submit duplicate-email/phone check (handleNextStep) — kept
  // separate from isLoading, which drives the final wizard submit.
  const [checkingAvailability, setCheckingAvailability] = useState(false);
  // Individual/owner-operator Step 2 — lanes + pricing collected via
  // IndividualLaneRatesStep (manual / bulk / area-radius). Kept in a ref
  // (not state) purely so submitTransporterData's closure always reads the
  // latest value without needing to be re-created on every lane change.
  const individualLaneRatesRef = useRef<LaneRate[]>(
    (() => {
      // A genuinely new signup (?new_session=1) must never surface the
      // previous attempt's lanes, even transiently. This check has to happen
      // right here in this same synchronous initializer — not in the
      // onboardingMode state initializer below (which clears the other draft
      // localStorage keys) or in a useEffect — because this ref's initializer
      // runs first, on the very same render, before either of those. Reading
      // sessionStorage before clearing it would load stale lanes into the
      // ref once, and being a ref (not state), nothing would ever re-read it.
      if (new URLSearchParams(window.location.search).get('new_session') === '1') {
        sessionStorage.removeItem('transporter_individual_lane_rates');
        return [];
      }
      try {
        const saved = sessionStorage.getItem('transporter_individual_lane_rates');
        return saved ? JSON.parse(saved) : [];
      } catch { return []; }
    })()
  );
  const [currentStep, setCurrentStep] = useState(() => {
    if (new URLSearchParams(window.location.search).get('new_session') === '1') return 0;
    const saved = localStorage.getItem('transporter_onboarding_current_step');
    return saved ? parseInt(saved, 10) : 0;
  });
  const [onboardingMode, setOnboardingMode] = useState<'selection' | 'ai_upload' | 'ai_processing' | 'ai_summary' | 'manual'>(() => {
    if (new URLSearchParams(window.location.search).get('new_session') === '1') {
      localStorage.removeItem('transporter_onboarding_mode');
      localStorage.removeItem('transporter_onboarding_current_step');
      localStorage.removeItem('transporter_onboarding_form_data');
      localStorage.removeItem('transporter_extracted_service');
      // Individual/owner-operator Step 2 lanes (see individualLaneRatesRef's
      // own initializer above, which already clears this key before this
      // block ever runs — this removeItem is kept here too so the "start
      // fresh" clearing logic for this key is visible in one place).
      sessionStorage.removeItem('transporter_individual_lane_rates');
      // None of these are scoped to a particular transporter/GST — they're
      // just whatever the last session (possibly a different company) left
      // behind. AddPrice.tsx falls back to transporter_extracted_price_rate
      // once transporter_price_rate is gone, and reuses transporter_zone_rates
      // whenever the new session's zone-label count happens to match the old
      // matrix's length (likely, since the zone taxonomy is standardized
      // across all transporters) — so leaving either behind just moves the
      // same stale-data leak one layer down instead of fixing it. A fresh
      // upload regenerates both from scratch anyway, so there's no real
      // "cache" benefit lost by clearing them here.
      clearPricingDraft(); // price rate, extracted rate, zone rates + their touched/owner bookkeeping
      return 'selection';
    }
    return (localStorage.getItem('transporter_onboarding_mode') as any) || 'selection';
  });
  const [extractionLogs, setExtractionLogs] = useState<string[]>([]);
  const [aiProgress, setAiProgress] = useState(0);
  const [extractionStatus, setExtractionStatus] = useState<'idle' | 'processing' | 'success' | 'failed'>('idle');


  // Business (GST-backed company) vs Individual (owner-operator, no GST) —
  // mirrors the shipper signup's "I AM A" toggle. Individual drops the GST
  // field/lookup and the merged Company Contact Name field in favour of
  // separate First/Last Name inputs; Logistics Network, Employee Details,
  // Pincodes Served and Fleet Size stay the same for both.
  // Sign-up is Business only now; the Individual branches below are kept for existing accounts' shared code paths.
  const [accountType] = useState<'business' | 'individual'>('business');
  // Transporter or aggregator (a business that sells several couriers, e.g. Shipshopy). An invite link can pre-choose it with
  // ?type=aggregator. An aggregator skips the rate steps: it adds each courier's login next, and each courier brings its own rates.
  const [orgType, setOrgType] = useState<'transporter' | 'aggregator'>(() => {
    try {
      const t = new URLSearchParams(window.location.search).get('type') || sessionStorage.getItem('transporter_signup_org_type');
      return t === 'aggregator' ? 'aggregator' : 'transporter';
    } catch { return 'transporter'; }
  });
  const isAggregator = orgType === 'aggregator' && accountType === 'business';
  const chooseOrgType = (t: 'transporter' | 'aggregator') => {
    setOrgType(t);
    try { sessionStorage.setItem('transporter_signup_org_type', t); } catch { /* private window */ }
    // Couriers replace "Independent" for an aggregator; a transporter with nothing ticked is independent again.
    setFormData((prev) => {
      const real = prev.networks.filter((n: string) => n !== 'independent');
      return { ...prev, networks: t === 'aggregator' ? real : (real.length ? real : ['independent']) };
    });
  };
  useEffect(() => { if (orgType === 'aggregator') chooseOrgType('aggregator'); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, []);

  // Pre-checked by default — unticking blocks "Next". Clicking "Terms & Conditions"
  // opens TermsModal; never a forced full-page gate.
  // Terms are agreed by continuing (notice above the button), so this stays true; kept for the submit guard.
  const termsAccepted = true;
  const [termsModalOpen, setTermsModalOpen] = useState(false);

  // Critical-fields safety net: companyName/address/stateName are backend-required
  // but never shown on Page 1 (GST + pincode autofill cover them in the common
  // case, and AI extraction on Page 2 gets a second chance). Checked fresh right
  // before every addtransporter POST, so there's no stale pass-through if the
  // user navigates back and forth without actually fixing anything.
  interface MissingField {
    id: 'companyName' | 'address' | 'stateName' | 'pincode';
    label: string;
    placeholder: string;
    maxLength: number;
  }
  const [missingFieldsModal, setMissingFieldsModal] = useState<{
    open: boolean;
    fields: MissingField[];
    values: Record<string, string>;
  }>({ open: false, fields: [], values: {} });

  // WhatsApp mirrors Mobile until the user edits WhatsApp directly (see its
  // onChange below) — same pattern as the shipper signup form. If both fields
  // are cleared back to empty, mirroring re-engages so a freshly-typed Mobile
  // number starts copying into WhatsApp again.
  const [sameAsPhone, setSameAsPhone] = useState(true);

  // Employee Details — pre-ticked "same as company details" by default: while
  // checked, Employee Name / Phone / Address all mirror the Company Contact
  // Name / Company Phone Number / Company Address fields (including once GST
  // lookup fills those in later), until the user explicitly unticks it — at
  // which point the three employee fields are cleared to blank so the user
  // types employee-specific details from scratch instead of editing a
  // pre-filled copy of the company's.
  // No employee panel on sign-up any more: the on-ground contact always mirrors the company contact (editable on Profile).
  const [employeeSameAsCompany] = useState(true);
  const wasEmployeeSameAsCompanyRef = useRef(employeeSameAsCompany);

  useEffect(() => {
    if (employeeSameAsCompany) {
      setFormData(prev => (
        prev.employeeName === prev.companyContactName &&
        prev.employeePhone === prev.phone &&
        prev.employeeAddress === prev.address
          ? prev
          : {
              ...prev,
              employeeName: prev.companyContactName,
              employeePhone: prev.phone,
              employeeAddress: prev.address,
            }
      ));
    } else if (wasEmployeeSameAsCompanyRef.current) {
      // Just unticked — clear once, don't keep wiping user input on every
      // later company-field change while it stays unticked.
      setFormData(prev => ({ ...prev, employeeName: '', employeePhone: '', employeeAddress: '' }));
    }
    wasEmployeeSameAsCompanyRef.current = employeeSameAsCompany;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [employeeSameAsCompany, formData.companyContactName, formData.phone, formData.address]);


  useEffect(() => {
    if (sameAsPhone) {
      setFormData(prev => (prev.whatsapp === prev.phone ? prev : { ...prev, whatsapp: prev.phone }));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sameAsPhone, formData.phone]);

  // No auto re-tick: unticking with an empty phone used to snap the WhatsApp box straight back on.

  // Individual mode collects First/Last Name directly instead of the merged
  // Company Contact Name field — keep companyContactName in sync from them so
  // submitTransporterData's existing first/last-split logic (built for the
  // Business merged field) still works unchanged for Individual signups.
  useEffect(() => {
    if (accountType !== 'individual') return;
    const merged = [formData.firstName, formData.lastName].filter(Boolean).join(' ').trim();
    setFormData(prev => (prev.companyContactName === merged ? prev : { ...prev, companyContactName: merged }));
  }, [accountType, formData.firstName, formData.lastName]);

  const navigate = useNavigate();

  // ─── GST Autofill ──────────────────────────────────────────────────────────
  const gstLookup = useGSTLookup();
  // true once the server says this GSTIN already belongs to a registered account
  const [gstTaken, setGstTaken] = useState(false);
  // Tell the user on the very first screen — as soon as a full GSTIN is in the
  // box — that it's already registered, instead of failing at the final Save.
  useEffect(() => {
    const gst = formData.gstNo.trim().toUpperCase();
    if (accountType !== 'business' || gst.length !== 15) { setGstTaken(false); return; }
    let cancelled = false;
    axios.get(`${API_BASE_URL}/api/transporter/auth/check-availability?gstNo=${encodeURIComponent(gst)}`)
      .then(r => { if (!cancelled) setGstTaken(!!r.data?.gstTaken); })
      .catch(() => { /* best-effort; Continue re-checks */ });
    return () => { cancelled = true; };
  }, [formData.gstNo, accountType]);
  const [, setGstFocused] = useState(false);
  const appliedGstinRef = useRef<string | null>(null);

  useEffect(() => {
    gstLookup.lookup(formData.gstNo || '', {
      companyName: formData.companyName || '',
      address: formData.address || '',
      state: formData.stateName || '',
      city: '',
      pincode: formData.pincode || '',
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [formData.gstNo]);

  useEffect(() => {
    const data = gstLookup.gstData;
    if (!data) return;
    if (gstLookup.status !== 'success' && gstLookup.status !== 'partial') return;
    if (appliedGstinRef.current === data.gstin) return;
    appliedGstinRef.current = data.gstin;

    if (gstLookup.status === 'partial') {
      if (data.stateName) setFormData(prev => ({ ...prev, stateName: data.stateName! }));
      return;
    }

    const conflictKeys = new Set(gstLookup.conflicts.map(c => c.key));
    setFormData(prev => {
      const updated = { ...prev };
      if (!conflictKeys.has('companyName') && data.legalName) updated.companyName = data.legalName;
      if (!conflictKeys.has('address') && data.address) updated.address = data.address;
      if (!conflictKeys.has('state') && data.stateName) updated.stateName = data.stateName;
      if (!conflictKeys.has('state') && !conflictKeys.has('city') && !conflictKeys.has('pincode') && data.pincode)
        updated.pincode = data.pincode;
      return updated;
    });
  }, [gstLookup.gstData, gstLookup.status, gstLookup.conflicts]); // eslint-disable-line react-hooks/exhaustive-deps

  // Office Pincode is no longer a visible input on Page 1 (removed per request —
  // "pincode will show in address"). The backend still hard-requires a clean
  // 6-digit pincode though: transporterAuth.js rejects addtransporter with
  // `!pincode`, and transporterModel.js stores it as Number(pincode) — so it
  // can't just go undefined. The GST-verify effect above already sets
  // formData.pincode from data.pincode on a clean (non-conflicting) match; this
  // is the fallback for every other path (GST conflict panel resolved without a
  // pincode key, partial GST status, or AI-extracted address with no separate
  // pincode field) — extract the trailing/embedded 6-digit sequence out of the
  // fetched Company Address text. Indian pincodes are always exactly 6 digits.
  useEffect(() => {
    if (/^\d{6}$/.test(formData.pincode)) return; // already have a valid one, don't clobber it
    if (!formData.address) return;
    const match = formData.address.match(/\b\d{6}\b/);
    if (match) {
      setFormData(prev => (/^\d{6}$/.test(prev.pincode) ? prev : { ...prev, pincode: match[0] }));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [formData.address, formData.pincode]);

  const handleConflictApply = useCallback((selectedKeys: string[]) => {
    const data = gstLookup.gstData;
    if (!data) return;
    setFormData(prev => {
      const updated = { ...prev };
      selectedKeys.forEach(key => {
        switch (key) {
          case 'companyName': if (data.legalName) updated.companyName = data.legalName; break;
          case 'address': if (data.address) updated.address = data.address; break;
          case 'state': if (data.stateName) updated.stateName = data.stateName; break;
          case 'pincode': if (data.pincode) updated.pincode = data.pincode; break;
        }
      });
      return updated;
    });
    gstLookup.dismissConflictPanel();
  }, [gstLookup]); // eslint-disable-line react-hooks/exhaustive-deps


  // Save to localStorage when state changes
  useEffect(() => {
    localStorage.setItem('transporter_onboarding_form_data', JSON.stringify(formData));
  }, [formData]);

  useEffect(() => {
    localStorage.setItem('transporter_onboarding_current_step', String(currentStep));
  }, [currentStep]);

  useEffect(() => {
    // Don't persist transient pipeline screens — refresh should restart from upload
    const persistMode = (onboardingMode === 'ai_processing' || onboardingMode === 'ai_summary')
      ? 'ai_upload'
      : onboardingMode;
    localStorage.setItem('transporter_onboarding_mode', persistMode);
  }, [onboardingMode]);

  useEffect(() => {
    // When loaded inside the FreightCompare parent iframe, always clear the
    // stale onboarding route so the user isn't permanently redirected to /addprice.
    if (window.parent !== window) {
      localStorage.removeItem('transporter_onboarding_active_route');
      return;
    }
    // Standalone mode (opened directly): honour the saved resume route.
    const activeRoute = localStorage.getItem('transporter_onboarding_active_route');
    if (activeRoute === '/addprice') {
      navigate('/addprice');
    }
  }, [navigate]);

  useReportIframeHeight([currentStep, onboardingMode]);

  // Zone names actually present in the uploaded/extracted service data — never
  // hardcode this empty, or AddPrice's Zone-to-Zone Rates step has nothing to show.
  const zones = useMemo(
    () => Array.from(new Set(uploadedService.map(s => s.zone).filter(Boolean))),
    [uploadedService]
  );

  // Parse the uploaded .xlsx ourselves so we can show a zone summary
  // (pincode counts, coverage) immediately, instead of waiting on the backend.
  useEffect(() => {
    if (!file) {
      setUploadedService([]);
      return;
    }
    let cancelled = false;
    setIsParsingFile(true);
    (async () => {
      try {
        // Shared, tested reader first (same one AddPrice uses): "pincode + zone + ODA + one price per zone" sheets. Only the pickup
        // zone's row is filled; the origin is the zone of the pickup pincode, else the cheapest (local) zone.
        const shared = (await readWorkbookRows(file)).map(parsePincodePriceRows).find(Boolean);
        if (shared) {
          if (cancelled) return;
          setUploadedService(shared.service);
          sessionStorage.setItem('transporter_zone_pincode_data', JSON.stringify(shared.service));
          const pickup = resolveOriginPincode(formData.pincode, formData.employeeAddress);
          const originZone = (pickup ? shared.service.find(e => String(e.pincode) === pickup)?.zone : undefined) ?? shared.originGuess;
          const labels = shared.zones;
          const matrix = labels.map(from => (from === originZone ? labels.map(to => shared.destinationPrices[to] || 0) : labels.map(() => 0)));
          try { localStorage.setItem('transporter_zone_rates', JSON.stringify({ labels, matrix })); } catch { /* storage full: user fills rates on the next page */ }
          return;
        }
        const buf = await file.arrayBuffer();
        const wb = XLSX.read(buf, { type: 'array' });
        const sheet = wb.Sheets[wb.SheetNames[0]];

        // Read as a raw grid (not header-keyed objects) — rate-card sheets like
        // DB Shenker's commonly repeat the header "Zone" for two unrelated
        // tables on the same sheet (one column mapping Pincode -> its own
        // zone, another further right mapping Zone -> Price per Kg for a
        // separate zone-rate list). sheet_to_json's header-object mode
        // collapses duplicate header names into a single key, silently
        // clobbering the pincode table's real zone with the rate table's zone
        // code on whichever rows the two tables overlap. Reading positionally
        // and resolving each "Zone" header to its own column index avoids that.
        const grid: any[][] = XLSX.utils.sheet_to_json<any[]>(sheet, { header: 1, blankrows: false });
        if (grid.length < 2) throw new Error('Sheet has no data rows');
        // Blank spacer columns between the two tables (common in rate-card
        // sheets like this one) leave holes in the raw row array — Array.prototype.map
        // skips holes and would leave them in `header` too, and header.findIndex()
        // (which does NOT skip holes) then calls .toLowerCase() on `undefined`
        // for those slots and throws. Array.from always walks every index.
        const headerRow = grid[0] || [];
        const header = Array.from({ length: headerRow.length }, (_, i) => String(headerRow[i] ?? '').trim());
        const dataRows = grid.slice(1);

        const findCol = (pred: (h: string) => boolean) => header.findIndex(h => pred(h.toLowerCase()));
        const pincodeCol = findCol(h => h === 'pincode');
        const odaCol = findCol(h => h === 'oda' || h === 'isoda');
        const zoneColIndices = header.reduce<number[]>((acc, h, i) => {
          if (h.toLowerCase() === 'zone') acc.push(i);
          return acc;
        }, []);
        const priceCol = findCol(h => h.includes('price') || h.includes('rate'));
        // Leftmost "Zone" column = the pincode's own zone; the rate table's
        // "Zone" column sits immediately alongside its Price column.
        const pincodeZoneCol = zoneColIndices[0] ?? -1;
        const rateZoneCol = zoneColIndices
          .filter(i => i !== pincodeZoneCol && (priceCol === -1 || i < priceCol))
          .pop() ?? -1;

        const parsed: { pincode: number; isOda: boolean; zone: string }[] = [];
        const zonePriceMap: Record<string, number> = {};
        const zoneFrequency: Record<string, number> = {};

        for (const row of dataRows) {
          if (pincodeCol !== -1 && pincodeZoneCol !== -1) {
            const pincode = Number(row[pincodeCol]) || 0;
            const zone = String(row[pincodeZoneCol] ?? '').trim();
            if (pincode > 0 && zone) {
              const odaRaw = String(row[odaCol] ?? 'false').toLowerCase();
              const isOda = odaRaw === 'true' || odaRaw === 'yes';
              parsed.push({ pincode, isOda, zone });
              zoneFrequency[zone] = (zoneFrequency[zone] || 0) + 1;
            }
          }
          // Single-table sheet (one "Zone" column + a price per pincode row): the price belongs to
          // the pincode's own zone, so fall back to that column when there is no separate rate table.
          const priceZoneCol = rateZoneCol !== -1 ? rateZoneCol : pincodeZoneCol;
          if (priceZoneCol !== -1 && priceCol !== -1) {
            const rz = String(row[priceZoneCol] ?? '').trim();
            const price = Number(row[priceCol]);
            if (rz && price > 0) zonePriceMap[rz] = price;
          }
        }

        if (cancelled) return;
        setUploadedService(parsed);
        if (parsed.length > 0) {
          sessionStorage.setItem('transporter_zone_pincode_data', JSON.stringify(parsed));
        } else {
          toast.error('No valid pincode/zone rows found in that file.');
        }

        // Zone-to-zone rate matrix: this sheet only has a flat Zone -> Price
        // per Kg list (one rate per destination zone), not a full
        // origin/destination matrix — same shape the AI-extraction pipeline
        // encounters. Only the pickup (origin) row is filled; the rest is left empty on purpose.
        if (Object.keys(zonePriceMap).length > 0 && parsed.length > 0) {
          // Same zone set/order as the `zones` memo below (derived from the
          // pincode table alone) — the matrix must line up 1:1 with whatever
          // zoneLabels AddPrice ends up rendering, or rates land under the
          // wrong column. A zone the rate table mentions but that has no
          // pincodes in this file isn't selectable anyway, so it's dropped.
          const allZones = Array.from(new Set(parsed.map(e => e.zone)));
          const hubZone = Object.keys(zoneFrequency).sort((a, b) => zoneFrequency[b] - zoneFrequency[a])[0] || allZones[0];
          // Single-origin sheet: only ONE row is real — the transporter's pickup. Its zone is the zone of the pickup pincode
          // when that pincode is in the sheet, else the busiest zone. Other rows stay empty and are hidden, never invented.
          const pickup = resolveOriginPincode(formData.pincode, formData.employeeAddress);
          const pickupZone = pickup ? parsed.find(e => String(e.pincode) === pickup)?.zone : undefined;
          const originZone = pickupZone && allZones.includes(pickupZone) ? pickupZone : hubZone;
          const matrix = allZones.map(from => (from === originZone ? allZones.map(to => zonePriceMap[to] || 0) : allZones.map(() => 0)));
          try {
            localStorage.setItem('transporter_zone_rates', JSON.stringify({ labels: allZones, matrix }));
          } catch (storageErr) {
            console.error('[Fill Manually] Failed to store zone rates:', storageErr);
          }
        }
      } catch (err) {
        console.error('Failed to parse uploaded service sheet', err);
        if (!cancelled) toast.error('Could not read zones from the uploaded file.');
      } finally {
        if (!cancelled) setIsParsingFile(false);
      }
    })();
    return () => { cancelled = true; };
  }, [file]);







  // --- Handlers ---
  const handleFormChange = (e: ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
    let { id, value } = e.target;

    // Dynamic constraints, space stripping, character length clamping
    if (id === 'companyName') {
      if (value.length > 100) {
        setErrors(prev => ({ ...prev, companyName: "Company name cannot exceed 100 characters" }));
        value = value.slice(0, 100);
      } else {
        setErrors(prev => ({ ...prev, companyName: undefined }));
      }
    }

    if (id === 'networkOther') {
      if (value.length > 40) {
        setErrors(prev => ({ ...prev, networkOther: "Network name cannot exceed 40 characters" }));
        value = value.slice(0, 40);
      } else {
        setErrors(prev => ({ ...prev, networkOther: undefined }));
      }
    }

    if (id === 'companyContactName' || id === 'employeeName' || id === 'firstName' || id === 'lastName') {
      value = value.replace(/[^a-zA-Z\s.'-]/g, '');
    }

    if (id === 'employeeAddress') {
      value = value.replace(/[^a-zA-Z0-9\s,.\-/&]/g, '');
      if (value.length > 200) {
        value = value.slice(0, 200);
      }
    }

    if (id === 'email') {
      // Only spaces are dropped while typing. Real addresses use - _ + and
      // long domains (ram_k@shree-logistics.in); the old letters/digits/@/.
      // filter and 30-char cap silently saved a different, wrong address.
      // Format is checked on submit with the same rule the backend uses.
      value = value.replace(/\s/g, '').slice(0, EMAIL_MAX);
      setErrors(prev => ({ ...prev, email: undefined }));
    }

    if (id === 'phone' || id === 'whatsapp' || id === 'employeePhone') {
      value = value.replace(/\D/g, '');
      if (value.length > 10) {
        value = value.slice(0, 10);
      }
    }

    if (id === 'password') {
      if (value.length > 30) {
        setErrors(prev => ({ ...prev, password: "Password cannot exceed 30 characters" }));
        value = value.slice(0, 30);
      } else {
        setErrors(prev => ({ ...prev, password: undefined }));
      }
    }

    if (id === 'transporterName') {
      // Letters and spaces only (matches every other name-type field in this
      // form, e.g. firstName/companyContactName), capped at 30 chars.
      value = value.replace(/[^a-zA-Z\s]/g, '').slice(0, 30);
    }

    if (id === 'gstNo') {
      value = value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 15);
      // The customer is starting to type a GST number into a previously-empty
      // field — the clearest possible signal that this is a fresh company,
      // whether or not the page ever reloaded with ?new_session=1. Clear any
      // pricing/zone-rate leftovers from a prior session right here instead
      // of waiting until AI extraction starts, so even the Charges page's
      // very first paint (before any upload) can't show stale numbers.
      // Guarded to formData.gstNo === '' so it only fires once per fresh
      // entry — not on every keystroke while typing/editing a GST already
      // in progress, and not when a resumed draft restores an existing value.
      if (formData.gstNo === '' && value !== '') {
        clearPricingDraft();
      }
    }

    if (id === 'pincode') {
      value = value.replace(/\D/g, '').slice(0, 6);
      setFormData(prev => {
        const updated = { ...prev, pincode: value };
        validateData(updated);
        return updated;
      });
      if (value.length === 6) {
        // 1. Instant local matching
        const localMatch = getIndianStateByPincode(value);
        if (localMatch) {
          setFormData(prev => {
            const updated = {
              ...prev,
              pincode: value,
              stateName: localMatch.state,
              address: prev.address ? prev.address : localMatch.city
            };
            validateData(updated);
            return updated;
          });
          setErrors(prev => ({ ...prev, pincode: undefined, stateName: undefined }));
        }

        // 2. Background API call (progressive enhancement)
        axios.get(`https://api.postalpincode.in/pincode/${value}`)
          .then(res => {
            if (res.data && res.data[0] && res.data[0].Status === 'Success') {
              const postOffice = res.data[0].PostOffice[0];
              const state = postOffice.State;
              const district = postOffice.District;
              setFormData(prev => {
                const updated = {
                  ...prev,
                  stateName: state,
                  address: prev.address && prev.address !== localMatch?.city ? prev.address : district
                };
                validateData(updated);
                return updated;
              });
              setErrors(prev => ({ ...prev, pincode: undefined, stateName: undefined }));
            } else {
              if (!localMatch) {
                setErrors(prev => ({ ...prev, pincode: 'Pincode not found' }));
              }
            }
          })
          .catch(() => { });
      }
      return;
    }

    if (id === 'address') {
      const words = value.trim().split(/\s+/).filter(Boolean).length;
      if (words > 120) {
        setErrors(prev => ({ ...prev, address: `Address cannot exceed 120 words (current: ${words} words)` }));
      } else {
        setErrors(prev => ({ ...prev, address: undefined }));
      }
    }

    if (id === 'numTrucks') {
      value = value.replace(/\D/g, '');
      if (Number(value) > 10000) {
        setErrors(prev => ({ ...prev, numTrucks: "Total Fleet Size cannot exceed 10000" }));
        value = '10000';
      } else {
        setErrors(prev => ({ ...prev, numTrucks: undefined }));
      }
    }

    setFormData(prev => {
      const updated = { ...prev, [id]: value };
      validateData(updated);
      return updated;
    });

    if (
      id !== 'address' &&
      id !== 'companyName' &&
      id !== 'networkOther' &&
      id !== 'email' &&
      id !== 'numTrucks' &&
      errors[id as keyof FormErrors]
    ) {
      setErrors(prev => ({ ...prev, [id]: undefined }));
    }
  };

  const handleBlur = (e: React.FocusEvent<HTMLInputElement | HTMLSelectElement>) => {
    const { id } = e.target;
    setTouched(prev => ({ ...prev, [id]: true }));
    validateData(formData);
  };

  // Page 1 Enter-to-advance, matching the shipper signup form: Enter moves to
  // the next field instead of doing nothing (or, with multiple fields in one
  // <form>, occasionally triggering an early submit).
  const focusField = (id: string) => {
    document.getElementById(id)?.focus();
  };

  const handleEnterToNext = (nextId?: string) => (e: React.KeyboardEvent<HTMLInputElement | HTMLSelectElement>) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    if (nextId) {
      focusField(nextId);
    } else {
      (e.currentTarget.form as HTMLFormElement | null)?.requestSubmit();
    }
  };

  // Backspace on an empty field steps back to the previous field, mirroring
  // the Enter-to-advance chain instead of leaving the user stuck.
  const handleBackspaceToPrev = (prevId?: string) => (e: React.KeyboardEvent<HTMLInputElement | HTMLSelectElement>) => {
    if (e.key === 'Backspace' && prevId && (e.currentTarget as HTMLInputElement).value === '') {
      // Without this, the same keystroke's default delete fires on whatever
      // gets focused next, eating a character there too.
      e.preventDefault();
      focusField(prevId);
    }
  };

  // --- Step 1 Validation ---
  const validateData = (data: IFormData) => {
    const newErrors: FormErrors = {};

    if (!data.companyName) {
      newErrors.companyName = "Company name is required";
    } else if (data.companyName.length > 40) {
      newErrors.companyName = "Company name cannot exceed 40 characters";
    }

    if (data.networks.includes('other')) {
      if (!data.networkOther.trim()) {
        newErrors.networkOther = "Network name is required";
      } else if (data.networkOther.length > 40) {
        newErrors.networkOther = "Network name cannot exceed 40 characters";
      }
    }

    // Email validation — optional for Individual (owner-operators mostly sign
    // up via phone); still validated for format when they do provide one.
    // Business accounts keep it required.
    if (!data.email) {
      if (accountType === 'business') newErrors.email = "Email is required";
    } else if (/\s/.test(data.email)) {
      newErrors.email = "Email cannot contain spaces";
    } else if (!EMAIL_RE.test(data.email)) {
      newErrors.email = "Enter a valid email address, e.g. name@company.in";
    }

    if (!data.password) {
      newErrors.password = "Password is required";
    } else if (data.password.length < 6) {
      newErrors.password = "Password must be at least 6 characters";
    } else if (data.password.length > 30) {
      newErrors.password = "Password cannot exceed 30 characters";
    }

    // Phone validation
    const phoneClean = data.phone.replace(/\D/g, '');
    const isAllZeros = /^0+$/.test(phoneClean);
    const startsWithValid = /^[6-9]/.test(phoneClean);

    if (!data.phone) {
      newErrors.phone = "Phone number is required";
    } else if (phoneClean.length !== 10) {
      newErrors.phone = "Contact phone must be exactly 10 digits";
    } else if (isAllZeros) {
      newErrors.phone = "Phone number cannot be all zeros";
    } else if (!startsWithValid) {
      newErrors.phone = "Phone must be a valid Indian mobile number starting with 6, 7, 8 or 9";
    }

    // GST validation — Individual accounts have no GSTIN at all.
    if (accountType === 'business') {
      const gstError = validateGST(data.gstNo);
      if (gstError) {
        newErrors.gstNo = gstError;
      }
    }

    // Address validation (word count check)
    const addressWords = data.address.trim().split(/\s+/).filter(Boolean).length;
    if (!data.address) {
      newErrors.address = "Address is required";
    } else if (addressWords > 120) {
      newErrors.address = `Address cannot exceed 120 words (current: ${addressWords} words)`;
    }

    if (!data.stateName) newErrors.stateName = "State is required";
    if (!/^\d{6}$/.test(data.pincode)) newErrors.pincode = "Enter a valid 6-digit pincode";

    if (accountType === 'business') {
      if (!data.companyContactName.trim()) {
        newErrors.companyContactName = "Company contact name is required";
      } else if (!/^[a-zA-Z\s]+$/.test(data.companyContactName)) {
        newErrors.companyContactName = "Contact name can only contain letters";
      }
    } else {
      if (!data.firstName.trim()) {
        newErrors.firstName = "First name is required";
      } else if (!/^[a-zA-Z\s]+$/.test(data.firstName)) {
        newErrors.firstName = "First name can only contain letters";
      }
      if (data.lastName && !/^[a-zA-Z\s]+$/.test(data.lastName)) {
        newErrors.lastName = "Last name can only contain letters";
      }
      if (!data.transporterName.trim()) {
        newErrors.transporterName = "Transporter name is required";
      } else if (!/^[a-zA-Z\s]+$/.test(data.transporterName)) {
        newErrors.transporterName = "Transporter name can only contain letters";
      }
    }

    // WhatsApp validation
    const whatsappClean = data.whatsapp.replace(/\D/g, '');
    const whatsappAllZeros = /^0+$/.test(whatsappClean);
    if (!data.whatsapp) {
      newErrors.whatsapp = "WhatsApp number is required";
    } else if (whatsappClean.length !== 10) {
      newErrors.whatsapp = "WhatsApp number must be exactly 10 digits";
    } else if (whatsappAllZeros || whatsappClean.startsWith('0')) {
      newErrors.whatsapp = "WhatsApp number cannot be all zeros or start with 0";
    }

    // Employee Details validation (optional fields, validated when filled)
    if (data.employeeName && !/^[a-zA-Z\s]+$/.test(data.employeeName)) {
      newErrors.employeeName = "Employee name can only contain letters";
    }

    const employeePhoneClean = data.employeePhone.replace(/\D/g, '');
    if (data.employeePhone) {
      if (employeePhoneClean.length !== 10) {
        newErrors.employeePhone = "Employee phone number must be exactly 10 digits";
      } else if (/^0+$/.test(employeePhoneClean) || employeePhoneClean.startsWith('0')) {
        newErrors.employeePhone = "Employee phone number cannot be all zeros or start with 0";
      }
    }

    if (data.employeeAddress && /[^a-zA-Z0-9\s,.\-/&]/.test(data.employeeAddress)) {
      newErrors.employeeAddress = "Employee office address cannot contain special characters";
    } else if (data.employeeAddress && data.employeeAddress.length > 200) {
      newErrors.employeeAddress = "Employee office address cannot exceed 200 characters";
    }

    // Fleet size / pincodes served are no longer asked on sign-up (editable later on Profile);
    // fleet size, when typed on the manual rates form, is still capped.
    if (data.numTrucks && Number(data.numTrucks) > 10000) {
      newErrors.numTrucks = "Total Fleet Size cannot exceed 10000";
    }

    setErrors(newErrors);
    return newErrors;
  };

  const handleGoogleSignupSuccess = async (credentialResponse: CredentialResponse) => {
    if (!credentialResponse.credential) {
      toast.error('Google sign-in failed. Please try again.');
      return;
    }
    setIsLoading(true);
    try {
      const result = await signupWithGoogle(credentialResponse.credential);
      if (result.success) {
        toast.success('Account created!');
        navigate('/dashboard');
      } else {
        toast.error(result.error ?? 'Google sign-up failed.');
      }
    } finally {
      setIsLoading(false);
    }
  };

  const handleNextStep = async (e: FormEvent) => {
    e.preventDefault();
    if (!termsAccepted) {
      toast.error('Please accept the Terms & Conditions to continue.');
      return;
    }
    if (checkingAvailability) return; // guard a fast double-click on Continue
    const newErrors = validateData(formData);

    // address/stateName/pincode aren't collected on this page — they're
    // auto-filled by the GST/pincode lookups, with a missing-fields safety net
    // right before final submit. Don't block Page 1 on them. companyName IS now
    // a visible, editable field on Page 1 for Business (auto-filled from GST
    // but user-correctable), so it stays a blocking error there; Individual
    // still has no companyName input, so it's excluded from blocking there too
    // — same missing-fields safety net at final submit covers it.
    const { address, stateName, pincode, ...rest } = newErrors;
    const page1Errors = accountType === 'individual' ? (() => { const { companyName, ...r } = rest; return r; })() : rest;

    if (isAggregator && !formData.networks.some((n: string) => n !== 'independent' && n !== 'other')) {
      toast.error('Select the couriers you sell.');
      return;
    }

    // Mark ALL fields as touched to display errors visually
    const allTouched: Record<string, boolean> = {};
    Object.keys(formData).forEach(k => {
      allTouched[k] = true;
    });
    setTouched(allTouched);

    if (Object.keys(page1Errors).length > 0) {
      toast.error(Object.values(page1Errors)[0] || 'Please fill all required fields correctly to continue.');
      return;
    }

    if (accountType === 'business' && gstTaken) {
      toast.error('This GST number is already registered. Please sign in instead.');
      return;
    }

    // Catch an already-registered email/phone right here, before the user
    // spends time on GST lookup, document upload, or (for Individual) the
    // whole Delivery Areas lane-entry step — instead of only discovering it
    // when addtransporter finally runs at the very end of the wizard.
    setCheckingAvailability(true);
    try {
      const params = new URLSearchParams();
      if (formData.email.trim()) params.set('email', formData.email.trim());
      if (formData.phone.trim()) params.set('phone', formData.phone.trim());
      if (accountType === 'business' && formData.gstNo.trim()) params.set('gstNo', formData.gstNo.trim());
      const { data } = await axios.get(`${API_BASE_URL}/api/transporter/auth/check-availability?${params.toString()}`);

      const dupErrors: FormErrors = {};
      if (data.gstTaken) { setGstTaken(true); toast.error('This GST number is already registered. Please sign in instead.'); return; }
      if (data.emailTaken) dupErrors.email = 'This email is already registered. Please log in instead.';
      if (data.phoneTaken) dupErrors.phone = 'This phone number is already registered. Please log in instead.';

      if (Object.keys(dupErrors).length > 0) {
        setErrors(prev => ({ ...prev, ...dupErrors }));
        toast.error(Object.values(dupErrors)[0]);
        return;
      }
    } catch (err) {
      // Availability check itself failing (network hiccup, etc.) shouldn't
      // hard-block signup — addtransporter's own duplicate check downstream
      // is still the source of truth, this is just an earlier warning.
      console.error('[check-availability] failed:', err);
    } finally {
      setCheckingAvailability(false);
    }

    // Verify first, rates after: a business account (and an aggregator, which has no rate card of its own) is created
    // here and gets its OTP now; a business then sets its rates on /addprice, logged in (upload or fill manually).
    if (isAggregator || accountType === 'business') { await handleSubmit(); return; }
    setCurrentStep(1);
  };




  // --- Final Submission ---
  // Gate: companyName/address/stateName are backend-required but never shown
  // on Page 1. GST + pincode autofill cover them in the common case, and AI
  // extraction on Page 2 gets a second chance — checked fresh every time
  // Submit is clicked, so there's nothing to bypass by navigating back and forth.
  const handleSubmit = async () => {
    const missing: MissingField[] = [];
    if (!formData.companyName.trim()) {
      missing.push({ id: 'companyName', label: 'Company Name', placeholder: 'Your registered company name', maxLength: 60 });
    }
    if (!formData.address.trim()) {
      missing.push({ id: 'address', label: 'Office Address', placeholder: 'Company office address', maxLength: 150 });
    }
    if (!formData.stateName.trim()) {
      missing.push({ id: 'stateName', label: 'State', placeholder: 'e.g. Maharashtra', maxLength: 40 });
    }
    if (!/^\d{6}$/.test(formData.pincode)) {
      missing.push({ id: 'pincode', label: 'Office Pincode', placeholder: 'Enter 6-digit pincode', maxLength: 6 });
    }

    if (missing.length > 0) {
      setMissingFieldsModal({
        open: true,
        fields: missing,
        values: {
          companyName: formData.companyName,
          address: formData.address,
          stateName: formData.stateName,
          pincode: formData.pincode,
        },
      });
      return;
    }

    await requireAddressThenSubmit();
  };

  const handleMissingFieldsConfirm = async () => {
    const emptyField = missingFieldsModal.fields.find(f => !missingFieldsModal.values[f.id]?.trim());
    if (emptyField) {
      toast.error(`${emptyField.label} is required.`);
      return;
    }
    const overrides: { companyName?: string; address?: string; stateName?: string; pincode?: string } = {};
    missingFieldsModal.fields.forEach(f => {
      overrides[f.id] = missingFieldsModal.values[f.id].trim();
    });
    setFormData(prev => ({ ...prev, ...overrides }));
    setMissingFieldsModal(prev => ({ ...prev, open: false }));
    await requireAddressThenSubmit(overrides);
  };

  const submitTransporterData = async (overrides?: { companyName?: string; address?: string; stateName?: string; pincode?: string }) => {
    const extractedService = localStorage.getItem('transporter_extracted_service');
    setIsLoading(true);
    const toastId = toast.loading('Uploading data...');

    const dataToSubmit = new FormData();
    // FIX: Cleanly handle key renaming and avoid duplicate data
    // `networks` is pulled out separately (like `zones` below) — it's an
    // array, and the generic Object.entries loop below does String(value) on
    // everything, which would comma-join an array instead of JSON-encoding
    // it the way the backend expects.
    const { stateName, companyContactName, networks, ...restOfData } = formData;
    const { stateName: stateNameOverride, ...otherOverrides } = overrides || {};

    // Company Contact Name is a single merged field in the UI, but the
    // backend (transporterAuth controller / transporter model) still expects
    // separate firstName/lastName fields. Split on the first space here, at
    // submit time: everything before the first space is firstName, everything
    // after (if any) is lastName; no space at all → whole string in firstName.
    const trimmedContactName = companyContactName.trim();
    const firstSpaceIdx = trimmedContactName.indexOf(' ');
    const derivedFirstName = firstSpaceIdx === -1 ? trimmedContactName : trimmedContactName.slice(0, firstSpaceIdx);
    const derivedLastName = firstSpaceIdx === -1 ? '' : trimmedContactName.slice(firstSpaceIdx + 1).trim();

    const finalData = {
      ...restOfData,
      ...otherOverrides,
      state: stateNameOverride || stateName,
      firstName: derivedFirstName,
      lastName: derivedLastName,
      // Individual/owner-operator accounts never fill in `companyName` (Step 1
      // only collects `transporterName` for them, GST-lookup autofill is
      // Business-only) — fall back to transporterName so the backend's
      // required-field check and the companyName-keyed Redis cache/model both
      // have something non-empty to work with.
      companyName: accountType === 'individual' ? (restOfData.transporterName || restOfData.companyName) : restOfData.companyName,
    };

    Object.entries(finalData).forEach(([key, value]) => {
      dataToSubmit.append(key, String(value));
    });
    // Individual accounts skip GST lookup + office address entirely (see
    // "Row 1 (Individual)" in the Step 1 JSX) — tell the backend so it doesn't
    // 400 on gstNo/address/state/pincode/officeStart/officeEnd being blank.
    dataToSubmit.append('accountType', accountType);
    if (isAggregator) dataToSubmit.append('orgType', 'aggregator');
    // Shipper invite link (?ref=) captured on landing — the server re-validates it.
    const referralCode = getStoredReferral();
    if (referralCode) dataToSubmit.append('referralCode', referralCode);
    // Another transporter's invite (?tref=): attribution only, the server re-validates it.
    const transporterReferralCode = getStoredTransporterReferral();
    if (transporterReferralCode) dataToSubmit.append('transporterReferralCode', transporterReferralCode);

    dataToSubmit.append('zones', JSON.stringify(zones.filter(z => z.trim()))); // Send non-empty zones
    dataToSubmit.append('networks', JSON.stringify(networks && networks.length > 0 ? networks : ['independent']));
    // Individual/owner-operator lanes + pricing from Step 2 (IndividualLaneRatesStep).
    // Empty array for Business accounts — harmless no-op on that side.
    dataToSubmit.append('individualLaneRates', JSON.stringify(individualLaneRatesRef.current));

    if (file) {
      dataToSubmit.append('sheet', file);
    } else if (extractedService) {
      dataToSubmit.append('service', extractedService);
      // AI-upload path only: link the files uploaded for it to this account.
      const rateFileIds = localStorage.getItem('transporter_rate_file_ids');
      if (rateFileIds) dataToSubmit.append('rateFileIds', rateFileIds);
    }

    try {
      const token = Cookies.get('authToken');

      await axios.post(`${API_BASE_URL}/api/transporter/auth/addtransporter`, dataToSubmit, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      // Individual accounts aren't actually done yet at this point — they
      // still have to verify OTP before they're logged in, so claiming
      // success here was misleading (and confusing right after an OTP
      // mismatch, which looks like the "success" toast lied). VerifyOtpPage's
      // own "Verified! Welcome aboard." toast is the real completion signal
      // for them. Business accounts still go on to fill in pricing at
      // /addprice, a genuinely separate save step, so their toast stays.
      // Rates come after OTP for a business with no sheet yet (see handleNextStep).
      const otpNow = accountType === 'individual' || isAggregator || (!file && !extractedService);
      if (otpNow) {
        toast.dismiss(toastId);
      } else {
        toast.success('Transporter added successfully!', { id: toastId });
      }
      sessionStorage.setItem("companyName", finalData.companyName);
      sessionStorage.setItem("zones", JSON.stringify(zones));
      sessionStorage.setItem("transporter_signup_email", formData.email);
      sessionStorage.setItem("transporter_signup_phone", formData.phone);
      // Read by VerifyOtpPage's Back button — individual/owner-operator
      // accounts skip straight from Delivery Areas to OTP verification
      // (no Price Configuration step exists for them), so Back from there
      // needs to know to return to signup details, not to /addprice.
      sessionStorage.setItem("transporter_signup_account_type", isAggregator ? 'aggregator' : accountType);

      // The draft (form data + step) is deliberately KEPT here: the signup is not finished until the price step / OTP is done, and
      // Back from either must reopen the details the user typed, not a blank form. AddPrice's final save and VerifyOtpPage clear it.
      // This manual-flow submit just created the transporter itself — clear
      // any stale 'pending AI creation' flag left over from an earlier,
      // abandoned AI-extraction attempt in this browser. Otherwise AddPrice
      // sees the flag still 'true', assumes it still needs to create the
      // transporter itself, finds the form data already cleared above (since
      // it was never meant to be needed again), and errors with "signup
      // details were lost" even though everything actually succeeded.
      localStorage.removeItem('transporter_pending_creation');

      // Individual/owner-operator accounts have no rate matrix / Price
      // Configuration to fill in — Delivery Areas' lane prices ARE their
      // pricing — so they go straight to OTP verification instead of
      // /addprice, which only Business accounts need. AddPrice.tsx's own
      // final submit is normally what fires /send-otp before navigating to
      // VerifyOtpPage (see its handleFinalSubmit) — individual accounts
      // skip that screen entirely, so this is now the only place that ever
      // sends their OTP; without it VerifyOtpPage shows "OTP sent" but none
      // ever went out.
      if (otpNow) {
        // Not awaited: the email + WhatsApp/SMS send takes seconds and the OTP page already shows its own resend timer, so
        // go there now instead of holding the user on this form. A failure surfaces as a toast on the OTP page.
        axios.post(`${API_BASE_URL}/api/transporter/auth/send-otp`, {
          email: formData.email || undefined,
          phone: formData.phone || undefined,
        }).catch((otpErr: any) => {
          console.warn('[signup] initial send-otp failed, VerifyOtpPage will retry on Resend:', otpErr?.response?.data?.message || otpErr.message);
          toast.error(otpErr?.response?.data?.message || "Couldn't send the OTP. Tap Resend on this screen.");
        });
        navigate('/transporter-verify-otp');
      } else {
        navigate('/addprice');
      }
    } catch (e: any) {
      const message = e.response?.data?.message || e.message || "An unknown error occurred.";
      toast.error(message, { id: toastId });
    } finally {
      setIsLoading(false);
    }
  };

  // Mandatory "Confirm Your Office Location" gate — shown right before the
  // real submit fires, for BOTH account types (Business's existing hidden
  // GST-driven address/state/pincode trio and Individual's total lack of any
  // address collection are both left untouched; this only adds the new
  // structured flatNumber/buildingName/area/landmark/city/lat/lng/placeId
  // fields, same additive relationship as CompleteTransporterProfileModal.tsx's
  // step 2). Single funnel point for both of the wizard's real submit call
  // sites (Business's handleSubmit/handleMissingFieldsConfirm and
  // Individual's IndividualLaneRatesStep onContinue) — interposed here
  // instead of threaded into the existing currentStep/onboardingMode
  // branching, which stays completely untouched.
  const [addressGateOpen, setAddressGateOpen] = useState(false);
  const addressGatePin = useModalIframePin(addressGateOpen);

  // The GST already gave us the office address as text; the gate below only exists to get map coordinates. Resolve them quietly
  // so a transporter whose GST address is fine is never asked for it again. Once per address; never touches address/state/pincode,
  // and "Edit on map" still lets them refine it.
  const geocodedAddressRef = useRef('');
  useEffect(() => {
    const addr = (formData.address || '').trim();
    if (addr.length < 10 || formData.lat || geocodedAddressRef.current === addr) return;
    let cancelled = false;
    geocodeAddress(addr).then(p => {
      if (cancelled) return;
      geocodedAddressRef.current = addr;
      if (!p) return;
      // Trust the pin only when Google lands in the GST pincode (e.g. "B-313 ... Okhla Phase 1, 110020" came back as
      // Badarpur 110076). Otherwise leave it unconfirmed so the transporter places the pin once. The text stays the GST address.
      setFormData(prev => (prev.lat || (prev.address || '').trim() !== addr || (prev.pincode && p.pincode && String(p.pincode) !== String(prev.pincode)) ? prev : {
        ...prev,
        lat: String(p.lat), lng: String(p.lng), placeId: p.placeId || '',
        area: prev.area || p.area || '', city: prev.city || p.city || '', formattedAddress: addr,
      }));
    }).catch(() => { if (!cancelled) geocodedAddressRef.current = addr; /* best-effort: the gate below still asks if this fails */ });
    return () => { cancelled = true; };
  }, [formData.address, formData.lat]);
  const pendingSubmitOverridesRef = useRef<Parameters<typeof submitTransporterData>[0]>(undefined);

  const requireAddressThenSubmit = async (overrides?: Parameters<typeof submitTransporterData>[0]) => {
    // Website: the GST address text is enough; if Google can't place it we go ahead without a pin (the pop-up stays for the app and for a missing address).
    if (IS_WEB ? (formData.lat || (formData.address || '').trim().length >= 10) : (formData.lat && (formData.flatNumber || '').trim())) {
      await submitTransporterData(overrides);
      return;
    }
    pendingSubmitOverridesRef.current = overrides;
    setAddressGateOpen(true);
  };

  const handleAddressGateConfirm = async () => {
    if (!formData.lat || (!IS_WEB && !(formData.flatNumber || '').trim())) {
      toast.error('Please confirm your office location first.');
      return;
    }
    setAddressGateOpen(false);
    await submitTransporterData(pendingSubmitOverridesRef.current);
  };


  const renderTerminal = (status: 'processing' | 'success' | 'failed') => {
    if (!isUttamGoyal) {
      if (status === 'processing') {
        // Deliberately compact and unobtrusive — this used to be a big
        // full-width animated card. Extraction now finishes by auto-
        // continuing straight to Price Configuration (no extra click), so
        // this only needs to reassure the user something is happening, not
        // hold their attention for the full ~2 minutes.
        return (
          <div className="mt-4 flex items-center gap-3 px-4 py-3 bg-blue-50 border border-blue-100 rounded-xl">
            <Loader2 className="w-5 h-5 text-blue-500 animate-spin shrink-0" />
            <div className="min-w-0">
              <p className="text-sm font-semibold text-blue-800">
                Reading your documents in the background… <span className="tabular-nums">{Math.round(aiProgress)}%</span>
              </p>
              <p className="text-xs text-blue-600">
                You'll be taken to Price Configuration automatically once it's done.
              </p>
            </div>
          </div>
        );
      }
      if (status === 'failed') {
        return (
          <div className="rounded-2xl border border-red-100 bg-red-50 p-5 text-sm text-red-600 mt-6 shadow-sm">
            <div className="flex items-start gap-3">
              <AlertTriangle className="w-5 h-5 text-red-500 shrink-0 mt-0.5" />
              <div>
                <p className="font-bold text-red-800">Extraction Failed</p>
                <p className="text-red-700 mt-1">
                  Something went wrong while reading your files. Please try again — if the problem continues, try uploading a clearer copy.
                </p>
              </div>
            </div>
            <div className="mt-4 flex justify-end">
              <button
                type="button"
                onClick={() => {
                  setOnboardingMode('ai_upload');
                  setExtractionStatus('idle');
                  setAiProgress(0);
                  setExtractionLogs([]);
                }}
                className="bg-red-600 hover:bg-red-700 text-white font-bold px-4 py-2 rounded-xl text-xs transition-colors"
              >
                Back to Upload
              </button>
            </div>
          </div>
        );
      }
      if (status === 'success') {
        return null;
      }
    }

    let headerBg = 'linear-gradient(135deg, #1e3a5f 0%, #0f172a 100%)';
    let headerBorder = '#1e293b';
    let statusLabel = 'Processing';
    let statusBadgeClass = 'bg-blue-500/10 border-blue-500/30 text-blue-300';
    let statusDotClass = 'bg-blue-400 animate-pulse';
    let icon = <Loader2 className="animate-spin text-blue-400" size={20} />;
    let subtext = 'Analysing sheets & profiles using document intelligence…';
    let progressBg = 'linear-gradient(90deg, #3b82f6, #60a5fa)';
    let progressShadow = 'rgba(96,165,250,0.6)';

    if (status === 'success') {
      headerBg = 'linear-gradient(135deg, #064e3b 0%, #022c22 100%)';
      headerBorder = '#065f46';
      statusLabel = 'Completed';
      statusBadgeClass = 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300';
      statusDotClass = 'bg-emerald-400';
      icon = <CheckCircle className="text-emerald-400" size={20} />;
      subtext = 'Extraction completed successfully. All data parsed.';
      progressBg = 'linear-gradient(90deg, #10b981, #34d399)';
      progressShadow = 'rgba(52,211,153,0.6)';
    } else if (status === 'failed') {
      headerBg = 'linear-gradient(135deg, #7f1d1d 0%, #450a0a 100%)';
      headerBorder = '#991b1b';
      statusLabel = 'Failed';
      statusBadgeClass = 'bg-red-500/10 border-red-500/30 text-red-300';
      statusDotClass = 'bg-red-400';
      icon = <AlertTriangle className="text-red-400" size={20} />;
      subtext = 'Extraction failed. Check error logs below.';
      progressBg = 'linear-gradient(90deg, #ef4444, #f87171)';
      progressShadow = 'rgba(248,113,113,0.6)';
    }

    return (
      <div className="rounded-2xl overflow-hidden shadow-2xl border border-slate-700 mt-6" style={{ background: '#0f1117' }}>
        {/* ── Header ── */}
        <div className="px-6 py-4 flex items-center justify-between" style={{ background: headerBg, borderBottom: `1px solid ${headerBorder}` }}>
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-slate-500/10 flex items-center justify-center ring-1 ring-slate-500/20">
              {icon}
            </div>
            <div>
              <h2 className="text-sm sm:text-base font-bold text-white tracking-tight">AI Document Ingestion Pipeline</h2>
              <p className="text-2xs sm:text-xs text-slate-300/70 mt-0.5">{subtext}</p>
            </div>
          </div>
          <div className={`flex items-center gap-2 border rounded-full px-3 py-1 ${statusBadgeClass}`}>
            <span className={`w-2 h-2 rounded-full ${statusDotClass}`} />
            <span className="text-xs font-semibold font-mono">{statusLabel}</span>
          </div>
        </div>

        {/* ── Progress ── */}
        <div className="px-6 py-3.5" style={{ borderBottom: '1px solid #1e293b' }}>
          <div className="flex justify-between items-center mb-1.5">
            <span className="text-2xs font-mono font-semibold text-slate-400 dark:text-[#6f93b8] uppercase tracking-widest">Extraction Engine</span>
            <span className="text-xs font-mono font-bold text-blue-400">{status === 'success' ? 100 : aiProgress}%</span>
          </div>
          <div className="w-full h-2 rounded-full overflow-hidden" style={{ background: '#1e293b' }}>
            <div
              className="h-full rounded-full transition-all duration-500"
              style={{
                width: `${status === 'success' ? 100 : aiProgress}%`,
                background: progressBg,
                boxShadow: `0 0 12px ${progressShadow}`,
              }}
            />
          </div>
        </div>

        {/* ── Terminal ── */}
        <div className="px-6 pt-3.5 pb-2">
          <div className="flex items-center justify-between mb-2">
            <div className="flex items-center gap-2">
              <div className="flex gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-red-500/80" />
                <span className="w-2.5 h-2.5 rounded-full bg-yellow-500/80" />
                <span className="w-2.5 h-2.5 rounded-full bg-green-500/80" />
              </div>
              <span className="text-2xs font-mono text-slate-500 dark:text-[#8fb0cf] ml-1">live extraction terminal</span>
            </div>
            {status !== 'processing' && (
              <button
                type="button"
                onClick={() => {
                  setOnboardingMode('ai_upload');
                  setExtractionStatus('idle');
                  setAiProgress(0);
                  setExtractionLogs([]);
                }}
                className="text-2xs font-bold text-blue-400 hover:text-blue-300 transition-colors flex items-center gap-1"
              >
                <ArrowLeft size={10} /> Back to Upload
              </button>
            )}
          </div>
          <div
            id="ai-console"
            className="h-48 overflow-y-auto rounded-xl p-4 font-mono text-2xs scroll-smooth"
            style={{ background: '#060910', border: '1px solid #1e293b' }}
          >
            {extractionLogs.length === 0 ? (
              <div className="text-slate-600 dark:text-[#8fb0cf] italic">Waiting for parser connection…</div>
            ) : (
              extractionLogs.map((line, idx) => (
                <div
                  key={idx}
                  className="leading-relaxed py-0.5"
                  style={{
                    color: line.startsWith('[ERROR]') ? '#f87171'
                      : line.startsWith('[DONE]') ? '#34d399'
                        : line.startsWith('[OK]') ? '#4ade80'
                          : line.startsWith('[START]') ? '#60a5fa'
                            : line.startsWith('[AI]') ? '#a78bfa'
                              : '#86efac',
                    borderLeft: `2px solid ${line.startsWith('[ERROR]') ? '#f87171' : line.startsWith('[DONE]') || line.startsWith('[OK]') ? '#4ade80' : '#1e3a5f'}`,
                    paddingLeft: '10px',
                  }}
                >
                  {line}
                </div>
              ))
            )}
          </div>
        </div>

        {/* ── Warning / Footer ── */}
        {status === 'processing' ? (
          <div className="mx-6 mb-4 mt-2 flex items-center gap-3 px-4 py-2.5 rounded-xl text-2xs font-medium" style={{ background: 'rgba(217,119,6,0.1)', border: '1px solid rgba(217,119,6,0.3)', color: '#fbbf24' }}>
            <AlertTriangle size={13} className="flex-shrink-0" />
            <span>Do not close this window or refresh while the OCR pipeline is running.</span>
          </div>
        ) : status === 'success' ? (
          <div className="mx-6 mb-4 mt-2 flex items-center gap-3 px-4 py-2.5 rounded-xl text-2xs font-medium" style={{ background: 'rgba(16,185,129,0.1)', border: '1px solid rgba(16,185,129,0.3)', color: '#34d399' }}>
            <CheckCircle size={13} className="flex-shrink-0" />
            <span>Successfully extracted details. Review summary above to continue.</span>
          </div>
        ) : (
          <div className="mx-6 mb-4 mt-2 flex items-center justify-between gap-3 px-4 py-2.5 rounded-xl text-2xs font-medium" style={{ background: 'rgba(239,68,68,0.1)', border: '1px solid rgba(239,68,68,0.3)', color: '#f87171' }}>
            <div className="flex items-center gap-3">
              <AlertTriangle size={13} className="flex-shrink-0" />
              <span>OCR pipeline failed. You can adjust files and retry extraction.</span>
            </div>
            <button type="button" onClick={() => setOnboardingMode('ai_upload')} className="bg-red-500/10 hover:bg-red-500/20 text-red-400 hover:text-red-300 px-3 py-1.5 rounded-lg border border-red-500/20 font-bold transition-colors">
              Back to Upload
            </button>
          </div>
        )}
      </div>
    );
  };



  // Placed in the third slot of row 1 for a transporter, after "Couriers you sell" for an aggregator.
  const contactPersonField = (
    <InputField id="companyContactName" label="Contact person name" icon={<User size={16} />} value={formData.companyContactName} onChange={handleFormChange} onBlur={handleBlur} onKeyDown={handleEnterToNext('phone')} error={touched.companyContactName ? errors.companyContactName : undefined} required />
  );

  // Inside the website the parent router owns /transporter/login; standalone it is this app's route.
  const goToSignin = () => {
    if (window !== window.parent) window.parent.postMessage({ type: 'navigate_to_signin' }, '*');
    else navigate('/transporter-signin');
  };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-[#08141f]/70 py-2 sm:py-3">
      <div className="mx-auto px-2 sm:px-4 md:px-6 w-full max-w-[96%] space-y-2">

        <AnimatePresence mode="wait">
          {/* Only Individual has a page 2 (its lanes). Business and aggregator go straight to OTP, so an old saved step shows page 1. */}
          {currentStep === 0 || accountType !== 'individual' ? (
            <motion.div
              key="page1"
              initial={{ opacity: 0, y: 15 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -15 }}
              className="max-w-[880px] mx-auto"
            >
              <div className="bg-white dark:bg-[#0d2438] shadow-2xl rounded-2xl overflow-hidden">
                {/* Thin accent strip replaces the old orange branding panel (bg-amber-500 follows the chosen accent). */}
                <div className="h-1.5 bg-amber-500" />

                <div className="p-4 sm:p-6 flex flex-col">
                  {/* Title with the Transporter | Aggregator switch inline; one helper line under it. */}
                  <div className="mb-4">
                    <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                      <h2 className="text-xl sm:text-2xl font-bold text-slate-800 dark:text-white">
                        Create your transporter account
                      </h2>
                      {accountType === 'business' && (
                        <div className="flex items-center gap-2 flex-shrink-0">
                          <span className="text-[13px] font-medium text-stone-600 dark:text-[#8fb0cf]">We are a</span>
                          <div className="inline-flex rounded-lg border border-stone-200 dark:border-[#1d3f5c] bg-stone-50 dark:bg-white/5 p-0.5" role="radiogroup" aria-label="Transporter or aggregator">
                            {([['transporter', 'Transporter'], ['aggregator', 'Aggregator']] as const).map(([v, label]) => (
                              <button key={v} type="button" role="radio" aria-checked={orgType === v} onClick={() => chooseOrgType(v)}
                                className={`px-3.5 py-1.5 text-xs font-bold rounded-md transition-colors ${orgType === v ? 'bg-amber-500 text-white shadow' : 'text-stone-500 dark:text-[#8fb0cf] hover:text-stone-700'}`}>{label}</button>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                    {accountType === 'business' && (
                      <p className="mt-0.5 text-sm text-stone-500 dark:text-[#8fb0cf]">
                        {orgType === 'aggregator'
                          ? 'You sell several couriers: pick them below, each gets its own login and rates.'
                          : 'You run your own vehicles or network. Enter your GST and we\'ll fill the rest.'}
                      </p>
                    )}
                  </div>

                  <form className="space-y-2.5" onSubmit={handleNextStep} noValidate>
                    {/* Verified-from-GST summary banner — sits above the GST Number
                        field once the lookup resolves. Replaces separate Company Name /
                        Company Address boxes with a single soft confirmation card,
                        matching the approved design reference. formData.companyName /
                        formData.address stay in state either way (still submitted,
                        still used by the pincode fallback effect) — this is purely how
                        they're displayed. */}
                    {accountType === 'business' && formData.companyName && !formData.address && (
                      <div className="flex items-start gap-2.5 rounded-[10px] border border-amber-200 bg-amber-50 px-3.5 py-2.5">
                        <CheckCircle2 className="w-[18px] h-[18px] text-amber-600 mt-0.5 flex-shrink-0" />
                        <div className="min-w-0">
                          <p className="text-[13px] font-semibold text-slate-900 dark:text-white truncate">
                            {formData.companyName || 'Company'}{formData.gstNo && <span className="text-stone-400 dark:text-[#6f93b8] font-normal"> · {formData.gstNo}</span>}
                          </p>
                          {formData.address && (
                            <p className="text-[11.5px] text-stone-500 dark:text-[#8fb0cf] mt-0.5 truncate">{formData.address} · verified from GST</p>
                          )}
                        </div>
                      </div>
                    )}
                    {accountType === 'business' && touched.pincode && errors.pincode && !!formData.address && (
                      <p className="-mt-1 text-xs text-red-600">Couldn't detect a pincode in the company address — {errors.pincode}</p>
                    )}

                    {accountType === 'business' ? (
                      <>
                        {/* Row 1 (Business): GST Number + Set Password + Logistics Network.
                            Office Pincode no longer has its own input — it's auto-populated
                            by the GST lookup (gstLookup effect below sets formData.pincode
                            from data.pincode directly), with a regex-extraction fallback from
                            the address text if the lookup ever omits it (see effect below). */}
                        {/* Transporter: GST | Company · Contact | Phone · Office address · E-mail | Password.
                            Aggregator: GST | Company · Couriers you sell · Contact | Phone · Office address · E-mail | Password. */}
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-3 items-start">
                          <div className="w-full">
                            <label htmlFor="gstNo" className="block text-[13px] font-medium text-stone-600 dark:text-[#8fb0cf] mb-1.5">
                              GST number
                            </label>
                            <div className="relative">
                              <span className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-stone-400 dark:text-[#6f93b8] pointer-events-none flex items-center justify-center">
                                <Hash size={16} />
                              </span>
                              <input
                                id="gstNo"
                                value={formData.gstNo}
                                onChange={handleFormChange}
                                onFocus={() => setGstFocused(true)}
                                onBlur={(e) => { setGstFocused(false); handleBlur(e); }}
                                onKeyDown={handleEnterToNext('companyName')}
                                required
                                placeholder="15-character GSTIN, e.g. 27ABCDE1234F1Z5"
                                maxLength={15}
                                className={`w-full h-[38px] pl-9 pr-9 border rounded-lg text-[13px] transition-colors duration-150
                                bg-white dark:bg-[#0d2438] text-slate-900 dark:text-white placeholder:text-stone-400 dark:text-[#6f93b8]
                                focus:outline-none focus:ring-2 focus:ring-amber-400/40 focus:border-amber-400
                                ${(touched.gstNo && errors.gstNo) ? 'border-red-400 ring-1 ring-red-400/30' : 'border-stone-200 dark:border-[#1d3f5c]'}`}
                                aria-invalid={!!(touched.gstNo && errors.gstNo)}
                              />
                              <span className="absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none">
                                {gstLookup.status === 'loading' && <Loader2 className="w-4 h-4 text-amber-500 animate-spin" />}
                                {gstLookup.status === 'success' && !gstLookup.showConflictPanel && !gstTaken && <CheckCircle2 className="w-4 h-4 text-green-500" />}
                                {gstLookup.status === 'failed' && <AlertTriangle className="w-4 h-4 text-orange-400" />}
                                {gstLookup.status === 'invalid' && <XCircle className="w-4 h-4 text-red-400" />}
                              </span>
                            </div>
                            {touched.gstNo && errors.gstNo && (
                              <p className="mt-1.5 text-xs text-red-600">{errors.gstNo}</p>
                            )}
                            {gstLookup.status === 'invalid' && (
                              <p className="mt-1 text-[10.5px] text-red-500">Invalid GSTIN format</p>
                            )}
                            {gstLookup.status === 'loading' && (
                              <p className="mt-1 text-[10.5px] text-amber-600">Looking up…</p>
                            )}
                            {gstTaken && (
                              <p className="mt-1 rounded-md bg-red-50 border border-red-200 px-2 py-1 text-[11.5px] font-semibold text-red-700">
                                This GST number is already registered. <button type="button" onClick={goToSignin} className="underline">Log in instead</button>
                              </p>
                            )}
                            {gstLookup.successMessage && !gstTaken && (
                              <p className="mt-1 text-[10.5px] text-green-600">{gstLookup.successMessage}</p>
                            )}
                            {gstLookup.errorMessage && (
                              <p className="mt-1 text-[10.5px] text-orange-500">{gstLookup.errorMessage}</p>
                            )}
                            {gstLookup.showConflictPanel && gstLookup.conflicts.length > 0 && (
                              <GSTConflictPanel
                                conflicts={gstLookup.conflicts}
                                onApply={handleConflictApply}
                                onKeep={gstLookup.dismissConflictPanel}
                              />
                            )}
                            {/* Live format check while typing; the full check (and lookup) runs at 15 characters. */}
                            {gstLookup.status !== 'invalid' && gstLookup.status !== 'success' && !(touched.gstNo && errors.gstNo) && (
                              formData.gstNo && !isGstinPrefix(formData.gstNo)
                                ? <p className="mt-1 text-[10.5px] text-red-500">Format: 2 digits, 5 letters, 4 digits, 1 letter, then 3 characters ({formData.gstNo.length}/15)</p>
                                : <p className="mt-1 text-[11px] text-amber-600">{formData.gstNo ? `${formData.gstNo.length}/15 · ` : ''}Enter GST and we'll fill your company details.</p>
                            )}
                          </div>
                          {/* Company Name — auto-filled from the GST lookup (gstLookup effect
                              below sets formData.companyName from data.legalName), but kept
                              editable here in case the registered legal name needs a tweak. */}
                          <InputField id="companyName" label="Company name" icon={<Building size={16} />} maxLength={100} placeholder="Fetched from GST" value={formData.companyName} onChange={handleFormChange} onBlur={handleBlur} onKeyDown={handleEnterToNext('companyContactName')} error={touched.companyName ? errors.companyName : undefined} required />
                          {/* Third slot: an aggregator's "Couriers you sell" (required, checked in handleNextStep).
                              A transporter isn't asked its network on sign-up any more: it stays at the
                              default ['independent'] and is editable later. Its slot goes to Contact person. */}
                          {isAggregator && (
                          <div className="w-full sm:col-span-2">
                            <NetworkMultiSelect
                              id="networks"
                              label="Couriers you sell"
                              icon={<Network size={16} />}
                              options={NETWORK_OPTIONS.filter((o) => o.value !== 'independent')}
                              value={formData.networks}
                              onChange={(next) => setFormData(prev => ({ ...prev, networks: next }))}
                              required
                            />
                            <AnimatePresence>
                              {formData.networks.includes('other') && (
                                <motion.div
                                  initial={{ opacity: 0, height: 0 }}
                                  animate={{ opacity: 1, height: 'auto' }}
                                  exit={{ opacity: 0, height: 0 }}
                                  className="mt-2 overflow-hidden"
                                >
                                  <InputField
                                    id="networkOther"
                                    label="Network Name"
                                    icon={<Building size={16} />}
                                    placeholder="Enter your network / franchise name"
                                    maxLength={40}
                                    value={formData.networkOther}
                                    onChange={handleFormChange}
                                    onBlur={handleBlur}
                                    error={touched.networkOther ? errors.networkOther : undefined}
                                  />
                                </motion.div>
                              )}
                            </AnimatePresence>
                          </div>
                          )}
                          {contactPersonField}
                          {/* Phone, with WhatsApp as a tick under it (same number by default). */}
                          <div className="w-full">
                            <InputField id="phone" label="Phone number" icon={<span className="text-[13px] font-medium text-stone-500 dark:text-[#8fb0cf]">+91</span>} type="tel" maxLength={10} placeholder="10-digit mobile number" value={formData.phone} onChange={handleFormChange} onBlur={handleBlur} onKeyDown={(e) => { handleEnterToNext(sameAsPhone ? 'email' : 'whatsapp')(e); handleBackspaceToPrev('companyContactName')(e); }} error={touched.phone ? errors.phone : undefined} required />
                            <label htmlFor="sameAsPhone" className="mt-1.5 flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-[#8fb0cf] cursor-pointer w-fit select-none">
                              <input
                                type="checkbox"
                                id="sameAsPhone"
                                checked={sameAsPhone}
                                onChange={(e) => setSameAsPhone(e.target.checked)}
                                className="h-3.5 w-3.5 rounded border-slate-300 dark:border-[#1d3f5c] text-amber-500 focus:ring-amber-400 cursor-pointer"
                              />
                              <WhatsAppIcon size={13} /> WhatsApp is on this number
                            </label>
                            {/* Shown only when unticked; while ticked the effect above mirrors phone into it. */}
                            {!sameAsPhone && (
                              <div className="mt-1.5">
                                <InputField
                                  id="whatsapp"
                                  label="WhatsApp number"
                                  icon={<WhatsAppIcon size={16} />}
                                  type="tel"
                                  maxLength={10}
                                  placeholder="10-digit WhatsApp number"
                                  value={formData.whatsapp}
                                  onChange={handleFormChange}
                                  onBlur={handleBlur}
                                  onKeyDown={(e) => { handleEnterToNext('email')(e); handleBackspaceToPrev('phone')(e); }}
                                  error={touched.whatsapp ? errors.whatsapp : undefined}
                                  required
                                />
                              </div>
                            )}
                          </div>
                          {/* Office address — additive, read-only view of the GST address that opens the
                              map picker on click. Reads formData.address but never writes it (or state/
                              pincode), so the GST lookup/autofill above is untouched; it only fills the
                              structured location fields the final "Confirm Your Office Location" gate
                              uses, and confirming here makes that gate skip itself. */}
                          {(gstLookup.status === 'success' || gstLookup.status === 'partial' || !!formData.address) && (
                            <div className="sm:col-span-2">
                              <OfficeAddressField
                                gstAddress={formData.address || ''}
                                value={{
                                  flatNumber: formData.flatNumber || '',
                                  buildingName: formData.buildingName || '',
                                  area: formData.area || '',
                                  landmark: formData.landmark || '',
                                  city: formData.city || '',
                                  lat: formData.lat ? Number(formData.lat) : null,
                                  lng: formData.lng ? Number(formData.lng) : null,
                                  placeId: formData.placeId || null,
                                  formattedAddress: formData.formattedAddress || '',
                                }}
                                onSave={(v) => setFormData(prev => ({
                                  ...prev,
                                  flatNumber: v.flatNumber,
                                  buildingName: v.buildingName,
                                  area: v.area,
                                  landmark: v.landmark,
                                  city: v.city,
                                  lat: v.lat != null ? String(v.lat) : '',
                                  lng: v.lng != null ? String(v.lng) : '',
                                  placeId: v.placeId || '',
                                  formattedAddress: v.formattedAddress,
                                }))}
                              />
                            </div>
                          )}
                          <InputField id="email" label="E-mail" icon={<Mail size={16} />} type="email" placeholder="you@company.com" value={formData.email} onChange={handleFormChange} onBlur={handleBlur} onKeyDown={(e) => { handleEnterToNext('password')(e); handleBackspaceToPrev(sameAsPhone ? 'phone' : 'whatsapp')(e); }} error={touched.email ? errors.email : undefined} required />
                          <div className="w-full">
                            <InputField id="password" label="Password" icon={<KeyRound size={16} />} type="password" maxLength={30} placeholder="6 to 30 characters" value={formData.password} onChange={handleFormChange} onBlur={handleBlur} onKeyDown={handleEnterToNext()} error={touched.password ? errors.password : undefined} required />
                          </div>
                        </div>
                      </>
                    ) : (
                      <>
                        {/* Row 1 (Individual): First Name + Last Name + Transporter Name.
                            Transporter Name replaces Logistics Network here — an individual/
                            owner-operator isn't part of a franchise network, they just need
                            a name for their one-truck operation (letters/spaces only, 30 char max). */}
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-4 gap-y-3">
                          <InputField id="firstName" label="First Name" icon={<Building size={16} />} value={formData.firstName} onChange={handleFormChange} onBlur={handleBlur} onKeyDown={handleEnterToNext('lastName')} error={touched.firstName ? errors.firstName : undefined} required />
                          <InputField id="lastName" label="Last Name (Optional)" icon={<Building size={16} />} value={formData.lastName} onChange={handleFormChange} onBlur={handleBlur} onKeyDown={handleEnterToNext('phone')} error={touched.lastName ? errors.lastName : undefined} />
                          <InputField id="transporterName" label="Transporter Name" icon={<Truck size={16} />} maxLength={30} value={formData.transporterName} onChange={handleFormChange} onBlur={handleBlur} onKeyDown={handleEnterToNext('phone')} error={touched.transporterName ? errors.transporterName : undefined} required />
                        </div>

                        {/* Row 2 (Individual): Mobile Number + WhatsApp Number + Email (optional) */}
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-4 gap-y-3">
                          <InputField id="phone" label="Mobile Number" icon={<Phone size={16} />} type="tel" maxLength={10} placeholder="10-digit mobile number" value={formData.phone} onChange={handleFormChange} onBlur={handleBlur} onKeyDown={(e) => { handleEnterToNext('whatsapp')(e); handleBackspaceToPrev('lastName')(e); }} error={touched.phone ? errors.phone : undefined} required />
                          <div className="w-full">
                            <InputField
                              id="whatsapp"
                              label="WhatsApp Number"
                              icon={<Phone size={16} />}
                              type="tel"
                              maxLength={10}
                              placeholder="10-digit WhatsApp number"
                              value={formData.whatsapp}
                              onChange={(e) => {
                                // Typing here directly stops auto-mirroring Mobile from this point on.
                                if (sameAsPhone) setSameAsPhone(false);
                                handleFormChange(e);
                              }}
                              onBlur={handleBlur}
                              onKeyDown={(e) => { handleEnterToNext('email')(e); handleBackspaceToPrev('phone')(e); }}
                              error={touched.whatsapp ? errors.whatsapp : undefined}
                              required
                            />
                            <label htmlFor="sameAsPhone" className="mt-1.5 flex items-center gap-1.5 text-xs text-slate-500 dark:text-[#8fb0cf] cursor-pointer w-fit">
                              <input
                                type="checkbox"
                                id="sameAsPhone"
                                checked={sameAsPhone}
                                onChange={(e) => setSameAsPhone(e.target.checked)}
                                className="h-3.5 w-3.5 rounded border-slate-300 dark:border-[#1d3f5c] text-amber-500 focus:ring-amber-400 cursor-pointer"
                              />
                              Same as Mobile Number
                            </label>
                          </div>
                          <InputField id="email" label="Email Address (Optional)" icon={<Mail size={16} />} type="email" value={formData.email} onChange={handleFormChange} onBlur={handleBlur} onKeyDown={(e) => { handleEnterToNext('password')(e); handleBackspaceToPrev('whatsapp')(e); }} error={touched.email ? errors.email : undefined} />
                        </div>

                        {/* Row 3 (Individual): Password only — Pincodes Served / Fleet Size
                            don't apply to a one-truck owner-operator, removed entirely. */}
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-4 gap-y-3">
                          <InputField id="password" label="Set Password" icon={<KeyRound size={16} />} type="password" maxLength={30} value={formData.password} onChange={handleFormChange} onBlur={handleBlur} error={touched.password ? errors.password : undefined} required />
                        </div>
                      </>
                    )}

                    <p className="pt-1 text-xs text-stone-500 dark:text-[#8fb0cf]">
                      By continuing you agree to the{' '}
                      <button type="button" onClick={() => setTermsModalOpen(true)} className="text-amber-600 hover:underline font-semibold">terms and conditions</button>.
                    </p>
                    <div>
                      <button type="submit" disabled={!termsAccepted || checkingAvailability} className="w-full h-11 inline-flex items-center justify-center gap-2 bg-amber-500 text-white text-[14px] font-semibold rounded-[9px] hover:bg-amber-600 disabled:opacity-50 disabled:cursor-not-allowed transition-colors focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-amber-500">
                        {checkingAvailability ? 'Checking…' : <>Continue <ArrowRight size={16} /></>}
                      </button>
                    </div>

                    <div className="relative py-1">
                      <div className="absolute inset-0 flex items-center" aria-hidden="true">
                        <div className="w-full border-t border-slate-200" />
                      </div>
                      <div className="relative flex justify-center text-xs">
                        <span className="bg-white dark:bg-[#0d2438] px-3 text-slate-400 font-medium">OR</span>
                      </div>
                    </div>

                    {/* Google's button has a fixed pixel width: never wider than the phone's card, or it doesn't draw. */}
                    <div className="flex justify-center min-h-[40px]">
                      <GoogleLogin
                        onSuccess={handleGoogleSignupSuccess}
                        onError={() => toast.error('Google sign-in failed. Please try again.')}
                        text="signup_with"
                        shape="rectangular"
                        width={String(Math.max(200, Math.min(320, (typeof window !== 'undefined' ? window.innerWidth : 400) - 72)))}
                      />
                    </div>
                    <p className="text-center text-xs text-stone-500 dark:text-[#8fb0cf]">
                      Already have an account? <button type="button" onClick={goToSignin} className="font-semibold text-amber-600 hover:underline">Log in</button>
                    </p>
                  </form>
                </div>
              </div>
            </motion.div>
          ) : accountType === 'individual' ? (
            // Individual/owner-operators skip the AI-document-extraction /
            // manual-zone-matrix route entirely — they don't have a rate-card
            // document to upload, just their own lanes + prices.
            <motion.div key="individual-lanes" initial={{ opacity: 0, y: 15 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -15 }}>
              <IndividualLaneRatesStep
                onBack={() => setCurrentStep(0)}
                initialLanes={individualLaneRatesRef.current}
                submitting={isLoading}
                onContinue={(lanes) => {
                  if (isLoading) return; // guards a fast double-click racing two submits (see IndividualLaneRatesStep's `submitting` prop doc)
                  individualLaneRatesRef.current = lanes;
                  sessionStorage.setItem('transporter_individual_lane_rates', JSON.stringify(lanes));
                  requireAddressThenSubmit();
                }}
              />
            </motion.div>
          ) : null}
        </AnimatePresence>

        {/* ── Global Terminal View (Never disappears if logs exist) ── */}
        {extractionLogs.length > 0 && onboardingMode !== 'ai_upload' && onboardingMode !== 'ai_processing' && onboardingMode !== 'selection' && (
          <div className="max-w-4xl mx-auto pb-8">
            {renderTerminal(extractionStatus === 'idle' ? 'processing' : extractionStatus)}
          </div>
        )}
      </div>

      <TermsModal open={termsModalOpen} onClose={() => setTermsModalOpen(false)} />

      <AnimatePresence>
        {missingFieldsModal.open && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center p-4"
          >
            <div className="absolute inset-0 bg-black/50 backdrop-blur-sm" />
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="relative bg-white dark:bg-[#0d2438] rounded-2xl shadow-2xl w-full max-w-md p-6"
            >
              <h3 className="text-lg font-bold text-slate-800 dark:text-white">
                {missingFieldsModal.fields.length} more detail{missingFieldsModal.fields.length === 1 ? '' : 's'} needed
              </h3>
              <p className="text-sm text-slate-500 dark:text-[#8fb0cf] mt-1 mb-4">
                We couldn't pull these from your GST number or documents — mind filling them in?
              </p>

              <div className="space-y-4">
                {missingFieldsModal.fields.map((field, idx) => (
                  <div key={field.id}>
                    <label className="block text-[11px] font-bold text-slate-500 dark:text-[#8fb0cf] uppercase tracking-wider mb-1">
                      {field.label} <span className="text-red-500">*</span>
                    </label>
                    <input
                      type="text"
                      autoFocus={idx === 0}
                      value={missingFieldsModal.values[field.id] || ''}
                      onChange={(e) => setMissingFieldsModal(prev => ({
                        ...prev,
                        values: { ...prev.values, [field.id]: e.target.value },
                      }))}
                      maxLength={field.maxLength}
                      placeholder={field.placeholder}
                      className="w-full px-3 py-2.5 border border-slate-300 dark:border-[#1d3f5c] rounded-md bg-slate-50 dark:bg-[#08141f] text-slate-800 dark:text-white placeholder:text-slate-400 dark:text-[#6f93b8] focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>
                ))}
              </div>

              <div className="mt-6 flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => setMissingFieldsModal(prev => ({ ...prev, open: false }))}
                  className="px-4 py-2.5 text-sm font-semibold text-slate-600 dark:text-[#8fb0cf] bg-slate-100 dark:bg-white/5 rounded-lg hover:bg-slate-200 transition-colors"
                >
                  Back
                </button>
                <button
                  type="button"
                  onClick={handleMissingFieldsConfirm}
                  disabled={isLoading}
                  className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-blue-600 rounded-lg shadow-sm hover:bg-blue-700 disabled:bg-blue-400 transition-colors"
                >
                  {isLoading ? <Loader2 size={16} className="animate-spin" /> : <ArrowRight size={16} />}
                  {isLoading ? "Submitting..." : "Confirm & Continue"}
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Mandatory "Confirm Your Office Location" gate — see
          requireAddressThenSubmit's comment above for why this sits here
          instead of inside the currentStep/onboardingMode wizard. Shown for
          BOTH account types, right before the real submit fires. */}
      <AnimatePresence>
        {addressGateOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center p-3"
            style={addressGatePin}
          >
            <div className="absolute inset-0 bg-black/50 backdrop-blur-sm" />
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="relative flex max-h-[calc(100vh-1.5rem)] flex-col bg-white rounded-2xl shadow-2xl w-full max-w-md md:max-w-3xl p-4 sm:p-5"
            >
              <h3 className="text-base font-bold text-slate-800">Confirm your office location</h3>
              <p className="text-[13px] text-slate-500 mb-3">
                We couldn't place your GST address exactly. Pickups are routed to the pin.
              </p>

              <div className="min-h-0 flex-1 overflow-y-auto">
              <AddressLocationPicker
                value={{
                  flatNumber: formData.flatNumber || '',
                  buildingName: formData.buildingName || '',
                  area: formData.area || '',
                  landmark: formData.landmark || '',
                  city: formData.city || '',
                  lat: formData.lat ? Number(formData.lat) : null,
                  lng: formData.lng ? Number(formData.lng) : null,
                  placeId: formData.placeId || null,
                  formattedAddress: formData.formattedAddress || '',
                }}
                // This gate opens because the GST address geocodes outside its own pincode, so re-using that address (or the
                // browser's GPS, which is wherever the user sits, not the office) would start on the wrong place.
                // Open on the GST pincode with nothing pinned; "Use my current location" stays one click away.
                areaHint={accountType === 'business' && formData.pincode ? [formData.pincode, formData.stateName, 'India'].filter(Boolean).join(', ') : undefined}
                autoRequestLocation={accountType !== 'business'}
                referenceAddress={accountType === 'business' ? formData.address : undefined}
                onChange={(v: AddressLocationValue) => {
                  setFormData(prev => ({
                    ...prev,
                    flatNumber: v.flatNumber,
                    buildingName: v.buildingName,
                    area: v.area,
                    landmark: v.landmark,
                    city: v.city,
                    lat: v.lat != null ? String(v.lat) : '',
                    lng: v.lng != null ? String(v.lng) : '',
                    placeId: v.placeId || '',
                    formattedAddress: v.formattedAddress,
                  }));
                }}
                onResolvedRegion={(r) => {
                  // Individual accounts have no State input anywhere in this
                  // wizard — derive it from the resolved place instead.
                  // Business already gets `stateName` from GST lookup (or
                  // manual entry via the missing-fields modal), so only
                  // fill in here when it's still blank — never overwrite
                  // either of those.
                  if (r.state) setFormData(prev => (prev.stateName ? prev : { ...prev, stateName: r.state }));
                }}
              />
              </div>

              <div className="mt-3 flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => setAddressGateOpen(false)}
                  disabled={isLoading}
                  className="px-4 py-2.5 text-sm font-semibold text-slate-600 bg-slate-100 rounded-lg hover:bg-slate-200 disabled:opacity-50 transition-colors"
                >
                  Back
                </button>
                <button
                  type="button"
                  onClick={handleAddressGateConfirm}
                  disabled={isLoading || !formData.lat || (!IS_WEB && !(formData.flatNumber || '').trim())}
                  className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-blue-600 rounded-lg shadow-sm hover:bg-blue-700 disabled:bg-blue-400 disabled:cursor-not-allowed transition-colors"
                >
                  {isLoading ? <Loader2 size={16} className="animate-spin" /> : <ArrowRight size={16} />}
                  {isLoading ? "Submitting..." : "Confirm & Continue"}
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}