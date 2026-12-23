// App only. The phone's Back button belongs to the app around this portal, which cannot see our pages: after a sign-up it left the
// portal for the "registered transporter or individual" screen. The app asks us first when we say we can go back
// (transporterIframeBackBridge.ts there), so Back goes: an open step -> its page -> the home page.
import React, { useEffect, useRef } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import { HOST } from '../config/host';
import { useAuth } from '../hooks/useAuth';

const HOME = /^\/(bookings|dashboard|overview)\/?$/;
// This frame was opened for a sign-up: leaving it would show the account chooser again, so home is where Back ends.
// Remembered, because a reload inside the frame starts on another page. The login frame starts on /transporter-signin.
export const openedForSignup = (path: string) => {
  try {
    if (/^\/transporter-signup/.test(path)) sessionStorage.setItem('fc_signup_frame', '1');
    else if (/^\/transporter-signin/.test(path)) return false;
    return sessionStorage.getItem('fc_signup_frame') === '1';
  } catch { return /^\/transporter-signup/.test(path); }
};
const signupFrame = typeof window !== 'undefined' && openedForSignup(window.location.pathname);

let pageBack: (() => void) | null = null;
/** A page's own step back while it is open (null: none). */
export const usePageBack = (fn: (() => void) | null) => {
  const latest = useRef(fn); latest.current = fn;
  const has = !!fn;
  useEffect(() => { if (!has) return; const mine = () => latest.current?.(); pageBack = mine; return () => { if (pageBack === mine) pageBack = null; }; }, [has]);
};

export const AppBack: React.FC<{ inSignup?: boolean }> = ({ inSignup = signupFrame }) => {
  const { isAuthenticated } = useAuth();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  // The rates wizard answers Back by itself (AddPrice.tsx); signed out, the sign-in and sign-up pages keep the app's own Back.
  const ours = HOST === 'app' && isAuthenticated && !/^\/(addprice|transporter-sign|transporter-verify)/.test(pathname);
  const home = HOME.test(pathname);
  useEffect(() => {
    if (!ours) return;
    window.parent.postMessage({ type: 'transporter_iframe_nav_state', canGoBack: !home || inSignup }, '*');
    const onBack = (e: MessageEvent) => {
      if (e.data?.type !== 'transporter_iframe_consume_back' || e.source !== window.parent) return;
      if (pageBack) pageBack();
      else if (!home) navigate('/bookings', { replace: true });
      else toast("You're on your home page. Use the phone's home button to leave the app.", { id: 'app-back' });
    };
    window.addEventListener('message', onBack);
    return () => { window.removeEventListener('message', onBack); window.parent.postMessage({ type: 'transporter_iframe_nav_state', canGoBack: false }, '*'); };
  }, [ours, home, inSignup, navigate]);
  return null;
};
