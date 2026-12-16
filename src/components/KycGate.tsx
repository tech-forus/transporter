// src/components/KycGate.tsx
import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useState, PropsWithChildren } from 'react';
import axios from 'axios';
import { API_BASE_URL } from '../config/apiConfig';
import KycWizardCard from './KycWizardCard';
import { useAuth } from '../hooks/useAuth';
import { useModalIframePin } from '../hooks/useModalIframePin';

type KycCheck = 'loading' | 'pass' | 'block' | 'error';

// KYC no longer blocks the page: it blocks the actions that need it. Accepting a booking checks kycDone and opens the
// wizard instead (Go public is also enforced by the server: approval needs verified KYC). Outside a gate: done.
const KycCtx = createContext<{ kycDone: boolean; openKyc: () => void; claimBanner: (on: boolean) => void }>({ kycDone: true, openKyc: () => {}, claimBanner: () => {} });
export const useKyc = () => useContext(KycCtx);

// A page that shows KYC inside its own "Finish setup" card (Bookings) hides the gate's KYC strip, so the same
// ask never appears twice. Layout effect: the strip is gone before the first paint.
export const useClaimKycBanner = (claim = true) => {
  const { claimBanner } = useKyc();
  useLayoutEffect(() => {
    if (!claim) return;
    claimBanner(true);
    return () => claimBanner(false);
  }, [claim, claimBanner]);
};

// Wraps just the page content of the private routes that require completed
// KYC (Header/Footer live outside, in MainLayout, so they stay visible and
// usable — only the page itself blurs). Always re-checks the backend rather
// than trusting the JWT's kycStatus hint, since admin review can flip status
// without the transporter logging in again. Fails closed: a network/auth
// error blocks access rather than silently letting the user through — see
// docs/superpowers/specs/2026-09-22-transporter-kyc-design.md "Error Handling".
axios.defaults.withCredentials = true;

const KycGateInner: React.FC<PropsWithChildren> = ({ children }) => {
  const [check, setCheck] = useState<KycCheck>('loading');
  const [wizardOpen, setWizardOpen] = useState(false);
  const [bannerClaimed, setBannerClaimed] = useState(false);
  const claimBanner = useCallback((on: boolean) => setBannerClaimed(on), []);
  // The wizard is a centred overlay over the page; inside the website iframe it pins to the visible screen.
  const pinStyle = useModalIframePin(wizardOpen);

  // `cancelled` guards only the mount-time call below (its cleanup can fire
  // mid-request on unmount); the re-check triggered from onComplete has no
  // such cleanup path since it's a user-initiated one-off, so it skips the
  // guard entirely rather than threading a ref through for no benefit.
  const checkStatus = useCallback((isCancelled?: () => boolean) => {
    return axios
      .get(`${API_BASE_URL}/api/transporter/kyc/status`, { timeout: 20000 })
      .then(({ data }) => {
        if (isCancelled?.()) return;
        const passable = data?.managedByOrganisation === true || data?.kycStatus === 'submitted' || data?.kycStatus === 'verified' || data?.kycStatus === 'exempt';
        setCheck(passable ? 'pass' : 'block');
      })
      .catch((err) => {
        if (isCancelled?.()) return;
        // Still fails closed, but a dropped connection or timeout is not "your KYC is missing": show a retry
        // instead of the upload wizard over a blurred page (looked like a frozen app on weak mobile data).
        // An auth/server answer (any HTTP status) keeps the old behaviour.
        setCheck(err?.response ? 'block' : 'error');
      });
  }, []);

  useEffect(() => {
    let cancelled = false;
    checkStatus(() => cancelled);
    return () => {
      cancelled = true;
    };
  }, [checkStatus]);

  if (check === 'loading') {
    return <div className="text-center mt-20 text-gray-600">Loading...</div>;
  }

  if (check === 'error') {
    return (
      <div className="mx-auto mt-16 max-w-sm rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-sm dark:border-[#1d3f5c] dark:bg-[#0d2438]">
        <p className="font-semibold text-slate-800 dark:text-white">Couldn't connect</p>
        <p className="mt-1 text-sm text-slate-500 dark:text-[#8fb0cf]">Check your internet and try again.</p>
        <button
          type="button"
          onClick={() => { setCheck('loading'); checkStatus(); }}
          className="mt-4 rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-700"
        >
          Retry
        </button>
      </div>
    );
  }

  if (check === 'block') {
    const openKyc = () => setWizardOpen(true);
    return (
      <KycCtx.Provider value={{ kycDone: false, openKyc, claimBanner }}>
        {!bannerClaimed && (
          <div className="mx-auto w-full max-w-7xl px-4 pt-4 sm:px-6">
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 dark:border-amber-900/40 dark:bg-amber-900/20">
              <p className="text-sm text-amber-900 dark:text-amber-100"><b>Finish your KYC</b> to accept bookings and go public. Aadhaar, a live selfie, business photos, a cancelled cheque, GST certificate, COI and rent or ownership proof.</p>
              <button type="button" onClick={openKyc} className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700">Start KYC</button>
            </div>
          </div>
        )}
        {wizardOpen && (
          <div
            className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/50 p-4 backdrop-blur-sm sm:items-center"
            style={pinStyle}
            onMouseDown={(e) => { if (e.target === e.currentTarget) setWizardOpen(false); }}
          >
            <div role="dialog" aria-modal="true" aria-label="Complete your KYC" className="flex w-full max-w-md flex-col items-center gap-2">
              <KycWizardCard onComplete={() => { setWizardOpen(false); setCheck('loading'); checkStatus(); }} />
              <button type="button" onClick={() => setWizardOpen(false)} className="rounded-lg bg-white/90 px-4 py-1.5 text-xs font-semibold text-slate-700 hover:bg-white">Finish later</button>
            </div>
          </div>
        )}
        {children}
      </KycCtx.Provider>
    );
  }

  return <>{children}</>;
};

// KYC is the owner's job (their documents stay hidden from a team member), so a team member goes straight through.
const KycGate: React.FC<PropsWithChildren> = ({ children }) => {
  const { user } = useAuth();
  return user?.role === 'employee' ? <>{children}</> : <KycGateInner>{children}</KycGateInner>;
};

export default KycGate;
