import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import axios from 'axios';
import GoPublicModal from './GoPublicModal';

vi.mock('axios');
vi.mock('react-hot-toast', () => ({ default: { success: vi.fn(), error: vi.fn() } }));

let pub: Record<string, unknown>;
let orgType: string | undefined;
let links: { linkId: string; shipperName: string; rateMode: string }[];

beforeEach(() => {
  orgType = undefined;
  links = [];
  vi.mocked(axios.get).mockImplementation(((url: string) => Promise.resolve(
    url.includes('/my-links') ? { data: { data: links } }
      : url.includes('/public/status') ? { data: { data: { eligible: true, visibility: 'private', rejectionReason: '', ...pub } } }
      : url.includes('/price/me/config') ? { data: { data: { priceRate: {}, zoneRates: { N1: { S1: 12 } } } } }
        : { data: { transporter: { origin: 'shipper_referral', orgType } } })) as any);
  vi.mocked(axios.post).mockReset();
});
afterEach(() => cleanup());

const open = () => render(<MemoryRouter><GoPublicModal open onClose={() => {}} /></MemoryRouter>);

describe('GoPublicModal', () => {
  it.each(['private', 'pending_public', 'public', 'rejected'])('asks for KYC first when it is not done (visibility %s)', async (visibility) => {
    pub = { visibility, kycStatus: 'not_started' };
    open();
    expect(await screen.findByText('Finish your KYC first')).toBeTruthy();
    expect(screen.getByText('Your contract rates stay private')).toBeTruthy();
    expect(screen.queryByText(/already public|request is with us/i)).toBeNull();
    expect(screen.queryByRole('button', { name: /go public/i })).toBeNull();
  });

  it('asks to fix a rejected KYC', async () => {
    pub = { kycStatus: 'rejected' };
    open();
    expect(await screen.findByText('Fix your KYC first')).toBeTruthy();
  });

  it('with KYC done, shows the privacy promise and sends the request', async () => {
    pub = { kycStatus: 'verified' };
    vi.mocked(axios.post).mockResolvedValue({ data: { data: { visibility: 'pending_public' } } });
    open();
    expect(await screen.findByText('Your contract rates stay private')).toBeTruthy();
    expect(axios.post).not.toHaveBeenCalled();
    fireEvent.click(await screen.findByRole('button', { name: /go public/i }));
    await vi.waitFor(() => expect(axios.post).toHaveBeenCalledWith(expect.stringMatching(/\/public\/request$/)));
  });

  it('warns before publishing main rates that a linked shipper uses', async () => {
    pub = { kycStatus: 'verified' };
    links = [{ linkId: 'L1', shipperName: 'Forus Electric', rateMode: 'shared' }, { linkId: 'L2', shipperName: 'Other Co', rateMode: 'custom' }];
    vi.mocked(axios.post).mockResolvedValue({ data: { data: { visibility: 'pending_public' } } });
    open();
    fireEvent.click(await screen.findByRole('button', { name: /go public/i }));
    expect(await screen.findByText('Check this before you go public')).toBeTruthy();
    expect(screen.queryByText(/Other Co/)).toBeNull();
    expect(screen.getByRole('link', { name: /set a separate rate/i }).getAttribute('href')).toBe('/profile/rates/edit?linkId=L1');
    expect(axios.post).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: /rates are fine/i }));
    await vi.waitFor(() => expect(axios.post).toHaveBeenCalled());
  });

  it('sends an aggregator to its courier lines to view rates', async () => {
    orgType = 'aggregator';
    pub = { kycStatus: 'verified' };
    open();
    const link = await screen.findByRole('link', { name: /view my rates first/i });
    await vi.waitFor(() => expect(link.getAttribute('href')).toBe('/lines'));
  });
});
