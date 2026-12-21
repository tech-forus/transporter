// Inside the Fleet app (HOST 'app') the vehicle number and driver name are optional, typed freely, and every optional step can be skipped.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import axios from 'axios';
import KycWizardCard from './KycWizardCard';
import DataRightsCard from './DataRightsCard';

vi.mock('axios');
vi.mock('react-hot-toast', () => ({ default: { success: vi.fn(), error: vi.fn() } }));
vi.mock('../config/host', () => ({ HOST: 'app', IS_WEB: false, IS_VIEWPORT_FRAME: true }));
const logout = vi.hoisted(() => vi.fn());
vi.mock('../hooks/useAuth', () => ({ useAuth: () => ({ user: { role: 'owner' }, logout }) }));
vi.mock('./LiveSelfieCapture', () => ({ default: () => null }));
const get = vi.mocked(axios.get);
const post = vi.mocked(axios.post);
const doc = (status: string) => ({ fileName: 'f.png', uploadedAt: '2026-09-29T10:00:00Z', status, rejectionReason: '' });
const ok = doc('verified');
const start = async (over: Record<string, unknown>, extra = {}) => {
  get.mockResolvedValue({ data: { success: true, kycStatus: 'rejected', vehicle: null, driver: null, documents: { aadhaar: ok, selfie: ok, businessPhotos: { ...ok, fileCount: 3 }, vehicleRc: ok, driverDl: ok, ...over }, ...extra } } as any);
  const onComplete = vi.fn();
  render(<KycWizardCard onComplete={onComplete} />);
  await screen.findByText(/Step 1 of/);
  return onComplete;
};
const pick = () => fireEvent.change(document.querySelector('input[type=file]') as HTMLInputElement, { target: { files: [new File(['x'], 'p.png', { type: 'image/png' })] } });
const sent = async () => { await waitFor(() => expect(post).toHaveBeenCalled()); return post.mock.calls[0][1] as FormData; };
beforeEach(() => { get.mockReset(); post.mockReset(); logout.mockReset(); post.mockResolvedValue({ data: { success: true } } as any); });
afterEach(() => cleanup());

describe('KYC wizard inside the Fleet app', () => {
  it('the number box keeps exactly what is typed, spaces included, so a typo can be corrected', async () => {
    await start({ vehicleRc: doc('rejected') });
    const box = screen.getByPlaceholderText('Number (optional)') as HTMLInputElement;
    for (const v of ['MH 12 AB 12345678', 'MH 12 AB1234', 'mh12-ab 1234']) { fireEvent.change(box, { target: { value: v } }); expect(box.value).toBe(v); }
    expect(screen.queryByText(/doesn't look like a vehicle number/)).toBeNull();
    pick(); fireEvent.click(screen.getByRole('button', { name: 'Submit' }));
    expect((await sent()).get('vehicleNumber')).toBe('MH12AB1234');
  });

  it('a wrong number shows a hint but does not block, and is left out', async () => {
    const done = await start({ vehicleRc: doc('rejected') });
    fireEvent.change(screen.getByPlaceholderText('Number (optional)'), { target: { value: 'ABC' } });
    expect(screen.getByText(/doesn't look like a vehicle number/)).toBeTruthy();
    pick(); fireEvent.click(screen.getByRole('button', { name: 'Submit' }));
    const fd = await sent();
    expect(fd.has('vehicleNumber')).toBe(false);
    expect(fd.has('vehicleRc')).toBe(true);
    await waitFor(() => expect(done).toHaveBeenCalled());
  });

  it('a licence goes without a driver name', async () => {
    await start({ driverDl: doc('rejected') });
    pick(); fireEvent.click(screen.getByRole('button', { name: 'Submit' }));
    expect((await sent()).has('driverDl')).toBe(true);
  });

  it('"Skip this step" works even after typing and picking, and submits when it is the last step', async () => {
    await start({ driverDl: doc('rejected') });
    fireEvent.change(screen.getByPlaceholderText('Driver name (optional)'), { target: { value: 'Ram' } });
    pick(); fireEvent.click(screen.getByRole('button', { name: 'Skip this step' }));
    const fd = await sent();
    expect(fd.has('driverDl')).toBe(false);
    expect(fd.has('driverName')).toBe(false);
    expect(post).toHaveBeenCalledTimes(1);
  });

  it('a required paper still cannot be skipped', async () => {
    await start({ aadhaar: doc('rejected') });
    expect(screen.queryByRole('button', { name: 'Skip this step' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Submit' }));
    expect(post).not.toHaveBeenCalled();
  });
});

describe('delete account inside the Fleet app', () => {
  it('asks for the phrase, then the code', async () => {
    post.mockResolvedValueOnce({ data: { success: true, sentTo: { phone: '******0002', email: null }, resendIn: 30 } } as any);
    render(<DataRightsCard />);
    fireEvent.click(screen.getByRole('button', { name: /Delete account/ }));
    const send = screen.getByRole('button', { name: 'Send code' }) as HTMLButtonElement;
    fireEvent.change(screen.getByLabelText('Type DELETE MY ACCOUNT'), { target: { value: 'delete my account' } });
    expect(send.disabled).toBe(true);
    fireEvent.change(screen.getByLabelText('Type DELETE MY ACCOUNT'), { target: { value: 'DELETE MY ACCOUNT' } });
    fireEvent.click(send);
    fireEvent.change(await screen.findByLabelText(/Enter the code sent to \*+0002/), { target: { value: '246810' } });
    fireEvent.click(screen.getByRole('button', { name: 'Delete my account' }));
    await waitFor(() => expect(logout).toHaveBeenCalled());
    expect(post.mock.calls[0][0]).toMatch(/delete-account\/otp$/);
    expect(post.mock.calls[1][1]).toEqual({ confirm: 'DELETE MY ACCOUNT', otp: '246810' });
  });
});
