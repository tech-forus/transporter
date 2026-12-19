// Changing the public rate must never change what an already-linked shipper pays.
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import axios from 'axios';
import GoLiveChoices, { keepLinkedRates } from './GoLiveChoices';

const navigate = vi.fn();
vi.mock('react-router-dom', async (orig) => ({ ...(await orig<typeof import('react-router-dom')>()), useNavigate: () => navigate }));
vi.mock('axios', () => ({ default: { get: vi.fn(), put: vi.fn(), post: vi.fn(), defaults: {} } }));
const setup = { needsSetup: false, setupPath: '/addprice' };
vi.mock('../hooks/useRateSetup', () => ({ useRateSetup: () => setup }));

const show = () => render(<MemoryRouter><GoLiveChoices accountType="business" kycLocked={false} underReview={false} onNeedKyc={() => {}} onClose={() => {}} /></MemoryRouter>);

beforeEach(() => {
  vi.mocked(axios.get).mockResolvedValue({ data: { data: [{ linkId: 'L1', shipperName: 'ZYX', rateMode: 'shared' }] } });
  vi.mocked(axios.put).mockResolvedValue({ data: {} });
});
afterEach(() => { cleanup(); vi.clearAllMocks(); vi.restoreAllMocks(); });

describe('GoLiveChoices', () => {
  it('remembers the choice when rates have to be added first', async () => {
    setup.needsSetup = true;
    show();
    fireEvent.click(screen.getByRole('button', { name: /^add rates/i }));
    expect(navigate).toHaveBeenCalledWith('/addprice', { state: { publish: true } });
    setup.needsSetup = false;
  });

  it('shows the dropdown even with one shipper, and publishes that contract', async () => {
    vi.mocked(axios.post).mockResolvedValue({ data: { data: { visibility: 'public' } } });
    show();
    await screen.findByText('ZYX');
    expect(screen.getByLabelText('Contract with')).toBeTruthy();
    fireEvent.click(screen.getByText('Make public'));
    await waitFor(() => expect(axios.post).toHaveBeenCalled());
    expect(vi.mocked(axios.post).mock.calls[0][1]).toEqual({ linkId: 'L1' });
    expect(await screen.findByText("Congratulations, you're live!")).toBeTruthy();
  });

  it('with different contracts, nothing can go public until one is chosen', async () => {
    vi.mocked(axios.get).mockResolvedValue({ data: { data: [{ linkId: 'L1', shipperName: 'ZYX', rateMode: 'shared' }, { linkId: 'L2', shipperName: 'ABC', rateMode: 'custom' }] } });
    vi.mocked(axios.post).mockResolvedValue({ data: { data: { visibility: 'public' } } });
    show();
    await screen.findByText('ABC');
    const button = screen.getByText('Choose a shipper first').closest('button')!;
    expect(button.disabled).toBe(true);
    fireEvent.change(screen.getByLabelText('Contract with'), { target: { value: 'L2' } });
    fireEvent.click(button);
    await waitFor(() => expect(axios.post).toHaveBeenCalled());
    expect(vi.mocked(axios.post).mock.calls[0][1]).toEqual({ linkId: 'L2' });
  });

  it('while KYC is being checked, offers nothing to choose or upload', () => {
    render(<MemoryRouter><GoLiveChoices accountType="business" kycLocked underReview onNeedKyc={() => {}} onClose={() => {}} /></MemoryRouter>);
    expect(screen.getByText('Your KYC is with us')).toBeTruthy();
    expect(screen.queryByText('Upload')).toBeNull();
    expect(screen.queryByLabelText('Contract with')).toBeNull();
  });

  it('with KYC not done, offers only KYC', () => {
    const onNeedKyc = vi.fn();
    render(<MemoryRouter><GoLiveChoices accountType="business" kycLocked underReview={false} onNeedKyc={onNeedKyc} onClose={() => {}} /></MemoryRouter>);
    expect(screen.queryByText('Upload')).toBeNull();
    expect(screen.queryByLabelText('Contract with')).toBeNull();
    fireEvent.click(screen.getByText('Start KYC'));
    expect(onNeedKyc).toHaveBeenCalled();
  });

  it('tells an already public transporter so, without asking again', () => {
    render(<MemoryRouter><GoLiveChoices accountType="business" kycLocked={false} underReview={false} onNeedKyc={() => {}} onClose={() => {}} done="public" already /></MemoryRouter>);
    expect(screen.getByText("You're already public")).toBeTruthy();
    expect(screen.queryByText('Upload')).toBeNull();
  });

  it('opening the upload screen changes nothing yet', async () => {
    show();
    fireEvent.click(screen.getByText('Upload'));
    expect(navigate).toHaveBeenCalledWith('/addprice', { state: { upload: true, from: '/overview' } });
    expect(axios.put).not.toHaveBeenCalled();
  });

  it('switches only shared-rate shippers to their own copy', async () => {
    vi.mocked(axios.get).mockResolvedValue({ data: { data: [{ linkId: 'L1', shipperName: 'ZYX', rateMode: 'shared' }, { linkId: 'L2', shipperName: 'ABC', rateMode: 'custom' }] } });
    await keepLinkedRates();
    expect(vi.mocked(axios.put).mock.calls).toHaveLength(1);
    expect(vi.mocked(axios.put).mock.calls[0][0]).toContain('/links/L1/mode');
  });

  it('preselects a card that belongs to no shipper', async () => {
    vi.mocked(axios.get).mockResolvedValue({ data: { data: [{ linkId: 'L2', shipperName: 'ABC', rateMode: 'custom' }] } });
    show();
    await screen.findByText('ABC');
    expect((screen.getByLabelText('Contract with') as HTMLSelectElement).value).toBe('main');
  });
});
