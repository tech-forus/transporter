import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';

const s = vi.hoisted(() => ({ HOST: 'app', signedIn: true, job: null as any }));
vi.mock('../config/host', () => ({ get HOST() { return s.HOST; }, IS_VIEWPORT_FRAME: true }));
vi.mock('../hooks/useAuth', () => ({ useAuth: () => ({ isAuthenticated: s.signedIn, user: {} }) }));
vi.mock('./job', () => ({ useJob: () => ({ job: s.job }) }));
import { AppBack, openedForSignup, usePageBack } from './AppBack';
import { TruckBar } from './TruckBar';

const Where = () => <p data-testid="at">{useLocation().pathname}</p>;
const at = () => screen.getByTestId('at').textContent;
let said: boolean[] = [];
const listen = (e: MessageEvent) => { if (e.data?.type === 'transporter_iframe_nav_state') said.push(e.data.canGoBack); };
const back = () => act(() => { window.dispatchEvent(new MessageEvent('message', { data: { type: 'transporter_iframe_consume_back' }, source: window })); });
const spy = vi.spyOn(window, 'postMessage').mockImplementation(((d: any) => listen({ data: d } as MessageEvent)) as any);
beforeEach(() => { said = []; Object.assign(s, { HOST: 'app', signedIn: true, job: null }); });
afterEach(() => { cleanup(); spy.mockClear(); });
const show = (path: string, inSignup = true, extra?: React.ReactNode) => render(<MemoryRouter initialEntries={[path]}><AppBack inSignup={inSignup} /><TruckBar /><Where />{extra}</MemoryRouter>);

describe('Back in the app', () => {
  it('★ after a sign-up, Back never leaves for the account chooser', () => {
    show('/start'); expect(said[said.length - 1]).toBe(true); back(); expect(at()).toBe('/bookings'); expect(said[said.length - 1]).toBe(true); back(); expect(at()).toBe('/bookings');
  });
  it('remembers the sign-up frame after a reload', () => { sessionStorage.clear(); expect([openedForSignup('/bookings'), openedForSignup('/transporter-signup'), openedForSignup('/bookings'), openedForSignup('/transporter-signin')]).toEqual([false, true, true, false]); });
  it('a normal login keeps the app\'s own "Exit?" on the home page', () => { show('/bookings', false); expect(said[said.length - 1]).toBe(false); });
  it('an open step goes back by itself first', () => { const step = vi.fn(); const P = () => { usePageBack(step); return null; }; show('/start', true, <P />); back(); expect(step).toHaveBeenCalledOnce(); expect(at()).toBe('/start'); });
  it('★ stays out of it on the website, when signed out and in the rates wizard', () => {
    s.HOST = 'web'; show('/profile'); cleanup(); s.HOST = 'app'; s.signedIn = false; show('/profile'); cleanup(); s.signedIn = true; show('/addprice'); expect(said).toEqual([]);
  });
});

describe('the strip at the top', () => {
  it('★ is there until the rates are saved', () => {
    for (const [status, needRates, text] of [['none', true, 'Add your rate card'], ['help', true, 'Our team is finishing'], ['reading', true, 'Reading your documents'], ['review', true, 'ready to check'], ['questions', true, 'quick question']] as const) {
      s.job = { status, needRates, files: [], questions: [{}] }; show('/bookings'); expect(screen.getByText(new RegExp(text))).toBeTruthy(); cleanup();
    }
    for (const j of [{ status: 'live', needRates: false }, { status: 'none', needRates: false }, { status: 'help', needRates: false }]) { s.job = { files: [], ...j }; show('/bookings'); expect(screen.queryByRole('progressbar')).toBeNull(); cleanup(); }
  });
});
