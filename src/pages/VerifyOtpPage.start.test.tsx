import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';

const host = vi.hoisted(() => ({ HOST: 'app' }));
vi.mock('../config/host', () => ({ get HOST() { return host.HOST; }, get IS_WEB() { return host.HOST !== 'app'; }, IS_VIEWPORT_FRAME: false }));
const post = vi.hoisted(() => vi.fn());
vi.mock('../lib/http', () => ({ default: { post, get: vi.fn() } }));
vi.mock('../hooks/useAuth', () => ({ useAuth: () => ({ loginWithToken: vi.fn(), user: null }) }));
vi.mock('../hooks/useReportIframeHeight', () => ({ useReportIframeHeight: () => {} }));
import VerifyOtpPage from './VerifyOtpPage';

const Where = () => <p data-testid="at">{useLocation().pathname}</p>;
const verify = async (reply: object) => {
  sessionStorage.setItem('transporter_signup_account_type', 'business'); sessionStorage.setItem('transporter_signup_email', 'a@b.in'); sessionStorage.setItem('transporter_signup_phone', '9000000001');
  post.mockImplementation(async (url: string) => ({ data: /verify-otp/.test(url) ? { success: true, token: 't', transporter: { accountType: 'business', rateSetupPending: true }, ...reply } : { success: true } }));
  render(<MemoryRouter initialEntries={[{ pathname: '/otp', state: { email: 'a@b.in', phone: '9000000001' } }]}><Where /><Routes><Route path="/otp" element={<VerifyOtpPage />} /><Route path="*" element={null} /></Routes></MemoryRouter>);
  const boxes = screen.getAllByRole('textbox');
  if (boxes.length > 1) boxes.slice(0, 6).forEach((b, i) => fireEvent.change(b, { target: { value: String(i + 1) } })); else fireEvent.change(boxes[0], { target: { value: '123456' } });
  const b = screen.queryByRole('button', { name: /verify/i }); if (b && !(b as HTMLButtonElement).disabled) fireEvent.click(b);
};
afterEach(() => { cleanup(); sessionStorage.clear(); post.mockReset(); });

describe('after the sign-up code', () => {
  it('★ the app goes on to the files page', async () => { host.HOST = 'app'; await verify({}); await waitFor(() => expect(screen.getByTestId('at').textContent).toBe('/start')); });
  it('★ the website keeps its own page', async () => { host.HOST = 'web'; await verify({}); await waitFor(() => expect(screen.getByTestId('at').textContent).toBe('/addprice')); });
});
