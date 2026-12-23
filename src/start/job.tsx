// App only (HOST === 'app'): the state of the rate documents being read in the background, shared by the truck bar and the
// start page. The work happens on the server (/api/transporter/onboarding), so leaving a page, or the app, changes nothing.
import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import http from '../lib/http';
import { HOST } from '../config/host';
import { useAuth } from '../hooks/useAuth';

export interface JobQuestion {
  id: string; title: string; help?: string | null; options: any[]; typed: boolean; error?: string | null; suggested?: number | null;
  kind?: 'grid' | 'numbers'; unit?: string; rows?: { key: string; label: string; count?: number; suggest?: string }[];
}
export interface JobQuote { title: string; error?: string; rate: number; kg: number; billedKg: number; freight: number; docket: number; fov: number; oda: number; fuel: number; other: number; gst: number; total: number }
export interface JobPartner { name: string; courier: string; pincodes: number; quotes: JobQuote[]; priceRate: Record<string, any>; zoneRates: Record<string, Record<string, number>>; photo?: boolean; coverage?: { notPincodes?: number } }
export interface JobReview { partners: JobPartner[]; notPriced: string[]; ignored: string[] }
export interface Job { status: 'none' | 'reading' | 'questions' | 'review' | 'help' | 'live'; files: string[]; startedAt?: string; questions?: JobQuestion[]; review?: JobReview; /** no rates saved yet */ needRates?: boolean }
export type Answer = number | string | Record<string, string>;

export const JOB_URL = '/api/transporter/onboarding';
const Ctx = createContext<{ job: Job | null; failed: boolean; refresh: () => Promise<void>; send: (files: File[], fresh?: boolean, onProgress?: (n: number) => void) => Promise<void>; answer: (a: Record<string, Answer>) => Promise<void> }>(
  { job: null, failed: false, refresh: async () => {}, send: async () => {}, answer: async () => {} });
export const useJob = () => useContext(Ctx);

/** The accounts this flow is for: a business's own login, inside the app. */
export const canStart = (user: any) => HOST === 'app' && !!user && user.accountType !== 'individual' && !user.isLine && user.role !== 'employee';

export const JobProvider: React.FC<React.PropsWithChildren> = ({ children }) => {
  const { isAuthenticated, user } = useAuth();
  const on = isAuthenticated && canStart(user);
  const [job, setJob] = useState<Job | null>(null);
  const [failed, setFailed] = useState(false);
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);

  const refresh = useCallback(async () => {
    try {
      const { data } = await http.get(JOB_URL);
      if (alive.current) { setJob(data); setFailed(false); }
    } catch { if (alive.current) setFailed(true); /* offline or a server restart: the next look tries again */ }
  }, []);

  useEffect(() => { if (on) refresh(); else setJob(null); }, [on, refresh]);
  // Look again every 3 s while something is being read (or the last look failed), every 10 s after two minutes, and when the
  // app comes back to the front.
  const wait = on && (failed || job?.status === 'reading');
  useEffect(() => {
    if (!wait) return;
    let t = 0; const began = Date.now();
    const look = () => { t = window.setTimeout(async () => { await refresh(); if (t) look(); }, Date.now() - began > 120000 ? 10000 : 3000); };
    look();
    return () => { window.clearTimeout(t); t = 0; };
  }, [wait, refresh]);
  useEffect(() => {
    if (!on) return;
    const back = () => { if (!document.hidden) refresh(); };
    document.addEventListener('visibilitychange', back);
    return () => document.removeEventListener('visibilitychange', back);
  }, [on, refresh]);

  const send = async (files: File[], fresh = false, onProgress?: (n: number) => void) => {
    const form = new FormData();
    if (fresh) form.append('fresh', '1');
    files.forEach((f) => form.append('files', f));
    await http.post(`${JOB_URL}/files`, form, { timeout: 180000, headers: { 'Content-Type': 'multipart/form-data' }, onUploadProgress: (e) => onProgress?.(e.total ? e.loaded / e.total : 0) });
    setJob({ status: 'reading', needRates: true, files: files.map((f) => f.name), startedAt: new Date().toISOString() });
  };
  const answer = async (answers: Record<string, Answer>) => {
    await http.post(`${JOB_URL}/answers`, { answers }, { timeout: 20000 });
    setJob((j) => ({ status: 'reading', files: j?.files || [], startedAt: new Date().toISOString() }));
  };
  return <Ctx.Provider value={{ job, failed, refresh, send, answer }}>{children}</Ctx.Provider>;
};
