// Regression: a KYC-blocked account got "Something went wrong" (in the website's iframe: a blank strip) because KycGate used
// IS_WEB without importing it. An aggregator organisation must see the wizard with the vehicle and driver steps optional.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, waitFor, cleanup, fireEvent } from '@testing-library/react';
import axios from 'axios';
import KycGate, { useKyc } from './KycGate';

vi.mock('axios');
vi.mock('../hooks/useAuth', () => ({ useAuth: () => ({ user: { _id: 'o1' } }) }));
(globalThis as any).IntersectionObserver = class { observe() {} unobserve() {} disconnect() {} };
afterEach(cleanup);

const status = (extra: object) => vi.mocked(axios.get).mockResolvedValue({ data: { success: true, kycStatus: 'not_started', documents: {}, ...extra } });

// The gate draws no banner of its own; a page opens the wizard from its action.
const Page = () => { const { openKyc } = useKyc(); return <><p>page</p><button onClick={openKyc}>Go public</button></>; };

describe('KycGate', () => {
  it('shows the page with no KYC banner, and opens the wizard when the page asks', async () => {
    status({});
    render(<KycGate><Page /></KycGate>);
    await waitFor(() => expect(screen.getByText('page')).toBeTruthy());
    expect(screen.queryByText('Finish your KYC')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Go public' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Start' }));
    await waitFor(() => expect(screen.getByText('Complete Your KYC')).toBeTruthy());
    expect(screen.getByText('Business Location Photos')).toBeTruthy();
  });
  it('asks an aggregator for the same two sign-up documents', async () => {
    status({ aggregator: true, needs: { gst: true } });
    render(<KycGate><Page /></KycGate>);
    fireEvent.click(await screen.findByRole('button', { name: 'Go public' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Start' }));
    await waitFor(() => expect(screen.getByText(/Step 1 of 2/)).toBeTruthy());
    expect(screen.queryByText('Aadhaar Card')).toBeNull();
  });
  it('lets a verified account through to the page', async () => {
    status({ kycStatus: 'verified' });
    render(<KycGate><p>page</p></KycGate>);
    await waitFor(() => expect(screen.getByText('page')).toBeTruthy());
  });
});
