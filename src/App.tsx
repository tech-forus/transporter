// src/App.tsx
import { useEffect } from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate, useNavigate, useLocation } from 'react-router-dom';
import AppErrorBoundary from './components/AppErrorBoundary';
import { GoogleOAuthProvider } from '@react-oauth/google';
import { AuthProvider, useAuth } from './hooks/useAuth'; // Ensure useAuth.tsx is correct
import { Toaster, ToastBar, toast } from 'react-hot-toast';
import { motion } from 'framer-motion';
import MainLayout from './components/layout/MainLayout'; // Assuming App.tsx is in src/
import LandingPage from './pages/LandingPage';
import SignUpPage from './pages/SignUpPage';
import SignInPage from './pages/SignInPage';
import BiddingDetails from './pages/BiddingDetails';
import ProfilePage from './pages/ProfilePage';
// import RatesPage from './pages/RatesPage'; // retired page, file kept (see the /profile/rates route)
import BidsPage from './pages/BidsPage';
import BookingsPage from './pages/BookingsPage';
import MisDisputesPage from './pages/MisDisputesPage';
import NotificationsPage from './pages/NotificationsPage';
import LinesPage from './pages/LinesPage';
import LinesReviewPage from './pages/LinesReviewPage';
import AggregatorDashboardPage from './pages/AggregatorDashboardPage';
import AddPrice from './pages/AddPrice';
import OnboardPage from './pages/OnboardPage';
import StartPage from './pages/StartPage';
import { JobProvider } from './start/job';
import { TruckBar } from './start/TruckBar';
import { AppBack } from './start/AppBack';
import VerifyOtpPage from './pages/VerifyOtpPage';
import TransporterKycPage from './pages/TransporterKycPage';
import FleetPage from './pages/FleetPage';
import KycGate from './components/KycGate';
import EmployeeFirstLoginGate from './components/EmployeeFirstLoginGate';
import ManagingBanner from './components/lines/ManagingBanner';
import TrackPage from './pages/TrackPage';
import ReferralBanner from './components/ReferralBanner';
import TransporterInviteBanner from './components/TransporterInviteBanner';
import InviteTransportersPage from './pages/InviteTransportersPage';
import ReferralAttachGate from './components/ReferralAttachGate';
import DashboardPage from './pages/DashboardPage';
import RatesEditorPage from './pages/RatesEditorPage';
import SetupLanesPage from './pages/SetupLanesPage';
import { pathAfterProfile, useRateSetup } from './hooks/useRateSetup';

// Old links to the retired "Rate Card & Zone Rates" page land here: an aggregator on My transporters, everyone else on Profile.
function RatesPageRetired() {
  const { isAggregator, loaded } = useRateSetup();
  if (!loaded) return null;
  return <Navigate to={isAggregator ? '/lines' : '/profile'} replace />;
}
import { captureReferralFromUrl } from './utils/referral';

// Remember a shipper invite code the moment the app loads — an already-signed-in transporter
// following an invite link is redirected off /transporter-signup before any banner could read it.
captureReferralFromUrl();
import CompleteTransporterProfileModal from './components/CompleteTransporterProfileModal';
import { useNeedsTransporterProfileGate } from './hooks/useTransporterProfileGate';
import { useEmbeddedTheme } from './hooks/useEmbeddedTheme';
import { HOST } from './config/host';
import { PRICE_KEY, ZONE_KEY, EXTRACTED_KEY, ZONE_PINCODES_KEY } from './utils/pricingDraft';



export const PrivateRoute: React.FC<React.PropsWithChildren> = ({ children }) => {
  const { isAuthenticated, loading } = useAuth();

  if (loading) {
    return <div className="text-center mt-20 text-gray-600">Loading...</div>; // Replace with spinner if needed
  }

  return (isAuthenticated) ? <>{children}</> : <Navigate to="/transporter-signin" replace />;
};


export const PublicRoute: React.FC<React.PropsWithChildren> = ({ children }) => {
  const { isAuthenticated, loading } = useAuth();

  if (loading) {
    return <div className="text-center mt-20 text-gray-600">Loading...</div>;
  }

  return (isAuthenticated)? <Navigate to="/dashboard" replace /> : <>{children}</>;
};

// An aggregator organisation (not one of its courier lines or desk staff) sells through couriers: its Dashboard shows the bookings of
// ALL its couriers (AggregatorDashboardPage), and setting the couriers up is the Courier lines page.
export const isAggregatorOwner = (user: any) => user?.orgType === 'aggregator' && !user.isLine && user.role !== 'employee';

// Bookings is the home page: an aggregator sees every courier's bookings, everyone else the single-carrier bookings feed.
export const BookingsSwitch: React.FC = () => {
  const { user } = useAuth();
  return isAggregatorOwner(user) ? <AggregatorDashboardPage /> : <BookingsPage />;
};

// "/dashboard" was the same screen; old links, logins and notifications that still point there land on /bookings.
// Keeps "?booking=<id>" (from the bell / notifications) so the booking still opens.
const DashboardRedirect: React.FC = () => {
  const { search } = useLocation();
  return <Navigate to={`/bookings${search}`} replace />;
};

// Lets the host page (freight-compare-frontend's TransporterProfileDropdown,
// when this app is embedded in its iframe) drive this app's own router — e.g.
// its "Profile" menu item, since it has no route of its own to link to, just
// tells this iframe to go to /profile. Needs to live inside <Router> for
// useNavigate() to work, unlike the logout listener in useAuth.tsx which
// only needs to flip auth state.
// A Google-signup transporter with an incomplete profile shouldn't get
// access to any app feature until the gate is cleared — mirrors
// freight-compare-frontend's ShipperProfileGate exactly.
const TransporterProfileGate: React.FC = () => {
  const { user } = useAuth();
  const { needsGate } = useNeedsTransporterProfileGate();
  const navigate = useNavigate();

  if (!needsGate || !user) return null;
  return (
    <CompleteTransporterProfileModal
      email={(user as any).email || ''}
      firstNameHint=""
      // loginWithToken (inside the modal) already cleared profileComplete, unmounting this. Next comes the
      // same rates step normal signup has: AddPrice for Business, the lane step for owner-operators.
      onComplete={(accountType) => navigate(pathAfterProfile(accountType), { replace: true })}
    />
  );
};

// Remounts the boundary on every route change, so an error on one page doesn't stick to the next one.
const RouteErrorBoundary: React.FC<React.PropsWithChildren> = ({ children }) => {
  const { pathname } = useLocation();
  return <AppErrorBoundary key={pathname}>{children}</AppErrorBoundary>;
};

// The portal is meant to be seen inside the website (its header, footer and accent). Opened directly on join.freightcompare.ai, a signed-in
// page is handed to the website, which loads it in its own frame and jumps to the same page (?go=); sign-in and sign-up go to the website's
// own routes (invite codes kept). Short invite links (/r /t /m) land on /transporter-signup and follow it. The privacy and delete-account
// pages are NOT handled here and stay where they are. Embedded (website/app) never redirects.
const WEBSITE_ORIGIN = 'https://freightcompare.ai';
const APP_PAGE = /^\/(dashboard|go-public|setup\/lanes|profile|invite|bidding|bookings|lines|notifications|track|mis-bills|transporter-kyc|addprice|onboard|start)(\/|$)/;

const HostNavigationListener: React.FC = () => {
  const navigate = useNavigate();
  const { pathname: routePath, search: routeSearch } = useLocation();
  // Embedded in the website: report the signed-in page so its address bar shows it (/transporter/portal/bookings).
  useEffect(() => {
    if (window.parent !== window && APP_PAGE.test(routePath)) {
      window.parent.postMessage({ type: 'transporter_route', path: routePath + routeSearch }, '*');
    }
  }, [routePath, routeSearch]);
  useEffect(() => {
    const { hostname, pathname, search } = window.location;
    // Unsaved rate drafts live in THIS origin's storage; the website frame is another origin, so with a draft here, stay (never strand it).
    // Only the pages that edit that draft (rates wizard, lanes, rates editor) need it; /dashboard, /lines, /bookings... always move to the website.
    let hasDraft = false;
    try { hasDraft = /^\/(addprice|setup\/lanes|profile\/rates\/edit)/.test(pathname) && [PRICE_KEY, ZONE_KEY, EXTRACTED_KEY, ZONE_PINCODES_KEY].some((k) => !!localStorage.getItem(k)); } catch { /* storage unavailable */ }
    if (HOST !== 'standalone' || hostname !== 'join.freightcompare.ai') return;
    if (pathname === '/transporter-signin') {
      window.location.replace(`${WEBSITE_ORIGIN}/transporter/login`);
    } else if (pathname === '/transporter-signup') {
      // The website's own sign-up route forwards exactly these invite params into the portal frame.
      const keep = new URLSearchParams();
      const current = new URLSearchParams(search);
      // A marketing link (?mref=) is credited from a SameSite=Lax cookie that the API only receives from this domain, not from the
      // website's cross-site frame. Leave those sign-ups here so the marketer keeps the credit.
      if (current.has('mref')) return;
      ['ref', 'tref', 'type'].forEach((k) => { const v = current.get(k); if (v) keep.set(k, v); });
      window.location.replace(`${WEBSITE_ORIGIN}/transporter/get-started${keep.toString() ? `?${keep}` : ''}`);
    } else if (APP_PAGE.test(pathname) && !hasDraft) {
      window.location.replace(`${WEBSITE_ORIGIN}/transporter/login?go=${encodeURIComponent(pathname + search)}`);
    }
  }, []);
  useEffect(() => {
    const handler = (event: MessageEvent) => {
      if (event.data?.type === 'request_transporter_navigate' && typeof event.data.path === 'string') {
        navigate(event.data.path);
      }
    };
    window.addEventListener('message', handler);
    return () => window.removeEventListener('message', handler);
  }, [navigate]);
  return null;
};

// Empty string is a safe fallback: GoogleOAuthProvider only breaks the app
// if a consumer actually renders <GoogleLogin> without a real client ID —
// same pattern freight-compare-frontend's App.tsx already uses.
const GOOGLE_CLIENT_ID = import.meta.env.VITE_GOOGLE_CLIENT_ID || '';

function App() {
  useEmbeddedTheme();
  return (
    <GoogleOAuthProvider clientId={GOOGLE_CLIENT_ID}>
    <AuthProvider> {/* AuthProvider now wraps everything */}
        <Router>
        {/* react-hot-toast has no built-in swipe-to-dismiss — a validation
            error toast (e.g. AddPrice.tsx's "Please fill in: ...") otherwise
            only goes away on its own timer. Reported live 2026-09-22: "this
            warning i cant remove by swiping". Wrapping each toast in a
            draggable div adds that without touching the toast's own look —
            ToastBar renders the exact same content/styling as plain
            <Toaster/> did. touchAction: 'pan-y' keeps page scroll working;
            only horizontal drag is captured for the swipe gesture itself. */}
        <Toaster>
          {(t) => (
            <motion.div
              drag="x"
              dragConstraints={{ left: 0, right: 0 }}
              dragElastic={0.85}
              onDragEnd={(_, info) => {
                if (Math.abs(info.offset.x) > 80 || Math.abs(info.velocity.x) > 500) {
                  toast.dismiss(t.id);
                }
              }}
              style={{ touchAction: 'pan-y' }}
            >
              <ToastBar toast={t} />
            </motion.div>
          )}
        </Toaster>
        <JobProvider>
        <HostNavigationListener />
        <TransporterProfileGate />
        <ReferralAttachGate />
        <EmployeeFirstLoginGate />
        <ManagingBanner />
        <AppBack />
        <TruckBar />
        <RouteErrorBoundary>
        <Routes>
          <Route path='/' element={<MainLayout><LandingPage /></MainLayout>} />
          <Route path="/transporter-signin" element={<PublicRoute><MainLayout><SignInPage /></MainLayout></PublicRoute>} />
          <Route path="/transporter-signup" element={<PublicRoute><MainLayout compact><ReferralBanner /><TransporterInviteBanner /><SignUpPage /></MainLayout></PublicRoute>} />
          {/* /dashboard is where an authenticated transporter always lands
              (see PublicRoute above) — shows the real direct-booking feed.
              The old bidding-marketplace "Available Bids" list moved to its
              own page at /profile/bids, linked from ProfilePage.tsx. */}
          {/* KycGate now sits INSIDE MainLayout (not wrapping it) — Header/
              Footer stay visible and usable while a blocked transporter sees
              only the page body blurred behind the KYC wizard overlay. */}
          <Route path="/dashboard" element={<DashboardRedirect />} />
          <Route path="/go-public" element={<Navigate to="/overview" replace />} />
          {/* First-time lane setup — outside KycGate, like /addprice, so rates come before KYC as in normal signup. */}
          <Route path="/setup/lanes" element={<PrivateRoute><MainLayout><SetupLanesPage /></MainLayout></PrivateRoute>} />
          <Route path="/profile/rates/edit" element={<PrivateRoute><MainLayout><KycGate><RatesEditorPage /></KycGate></MainLayout></PrivateRoute>} />
          <Route path="/bidding/details/:id" element={<PrivateRoute><MainLayout><KycGate><BiddingDetails /></KycGate></MainLayout></PrivateRoute>} />
          <Route path="/profile" element={<PrivateRoute><MainLayout><KycGate><ProfilePage /></KycGate></MainLayout></PrivateRoute>} />
          {/* "Rate Card & Zone Rates" page retired for every transporter. RatesPage.tsx is kept: to bring it back, swap this line for
              <Route path="/profile/rates" element={<PrivateRoute><MainLayout><KycGate><RatesPage /></KycGate></MainLayout></PrivateRoute>} /> */}
          <Route path="/profile/rates" element={<PrivateRoute><RatesPageRetired /></PrivateRoute>} />
          <Route path="/invite" element={<PrivateRoute><MainLayout><KycGate><InviteTransportersPage /></KycGate></MainLayout></PrivateRoute>} />
          <Route path="/profile/fleet" element={<PrivateRoute><MainLayout><KycGate><FleetPage /></KycGate></MainLayout></PrivateRoute>} />
          <Route path="/profile/bids" element={<PrivateRoute><MainLayout><KycGate><BidsPage /></KycGate></MainLayout></PrivateRoute>} />
          <Route path="/overview" element={<PrivateRoute><MainLayout><KycGate><DashboardPage /></KycGate></MainLayout></PrivateRoute>} />
          <Route path="/bookings" element={<PrivateRoute><MainLayout><KycGate><BookingsSwitch /></KycGate></MainLayout></PrivateRoute>} />
          <Route path="/lines" element={<PrivateRoute><MainLayout><KycGate><LinesPage /></KycGate></MainLayout></PrivateRoute>} />
          <Route path="/lines/review" element={<PrivateRoute><MainLayout><KycGate><LinesReviewPage /></KycGate></MainLayout></PrivateRoute>} />
          <Route path="/lines/new" element={<PrivateRoute><MainLayout><KycGate><LinesPage /></KycGate></MainLayout></PrivateRoute>} />
          <Route path="/notifications" element={<PrivateRoute><MainLayout><NotificationsPage /></MainLayout></PrivateRoute>} />
          <Route path="/track" element={<PrivateRoute><MainLayout><TrackPage /></MainLayout></PrivateRoute>} />
          <Route path="/mis-bills" element={<PrivateRoute><MainLayout><KycGate><MisDisputesPage /></KycGate></MainLayout></PrivateRoute>} />
          <Route path="/transporter-kyc" element={<PrivateRoute><MainLayout><TransporterKycPage /></MainLayout></PrivateRoute>} />
          {/* App only: files first, the other steps while they are read (src/start/). The website keeps /addprice. */}
          <Route path="/start" element={HOST === 'app' ? <PrivateRoute><StartPage /></PrivateRoute> : <Navigate to="/addprice" replace />} />
          <Route path="/addprice" element={<MainLayout><AddPrice /></MainLayout>} />
          <Route path="/onboard" element={<PrivateRoute><MainLayout><OnboardPage /></MainLayout></PrivateRoute>} />
          <Route path="/transporter-verify-otp" element={<MainLayout><VerifyOtpPage /></MainLayout>} />
        </Routes>
        </RouteErrorBoundary>
        </JobProvider>
      </Router>
    </AuthProvider>
    </GoogleOAuthProvider>
  );
}

export default App;