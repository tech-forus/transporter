import { useEffect, useState } from 'react';
import axios from 'axios';
import { API_BASE_URL } from '../config/apiConfig';
import { getStoredReferral } from '../utils/referral';

// The shipper this transporter is working with, for wording like "your rate contract with Forus Electric".
// Before the account exists the name comes from the invite code; after signup, from the linked shipper.
// Empty when there is no shipper (plain sign-up), so callers fall back to neutral wording.
export function useInviterName(): string {
  const [name, setName] = useState('');
  useEffect(() => {
    let live = true;
    const done = (n?: string) => { if (n && live) setName(n) };
    const code = getStoredReferral();
    const viaLink = () => axios.get(`${API_BASE_URL}/api/vendor-referral/my-links`, { withCredentials: true })
      .then((r) => done(r.data?.data?.[0]?.shipperName)).catch(() => { /* not signed in or no link */ });
    if (code) {
      axios.get(`${API_BASE_URL}/api/vendor-referral/public/${code}`)
        .then((r) => (r.data?.valid ? done(r.data.inviterName) : viaLink())).catch(viaLink);
    } else viaLink();
    return () => { live = false; };
  }, []);
  return name;
}

/** " with Forus Electric" or "" */
export const withShipper = (name: string) => (name ? ` with ${name}` : '');
