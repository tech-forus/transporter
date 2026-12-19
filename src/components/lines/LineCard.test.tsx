import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import axios from 'axios';
import LineCard, { type Line } from './LineCard';
import { PincodesCell, TrackingCell } from './LineCells';

vi.mock('axios');
vi.mock('react-hot-toast', () => ({ default: { success: vi.fn(), error: vi.fn() } }));
vi.mock('../../lib/serviceabilitySheet', () => ({ parseServiceabilitySheet: vi.fn() }));
import { parseServiceabilitySheet } from '../../lib/serviceabilitySheet';
const post = vi.mocked(axios.post);
const patch = vi.mocked(axios.patch);
const put = vi.mocked(axios.put);

const line = (over: Partial<Line> = {}): Line => ({
  _id: 'L1', courier: 'Delhivery', companyName: 'Delhivery (Shipshopy)', email: 'd@s.in', kycStatus: 'verified', trackingLink: '',
  ratesStatus: 'ok', ratesUpdatedAt: '2026-11-20T10:00:00Z', ratesUpdatedBy: { name: 'Delhivery (Shipshopy)', kind: 'courier' },
  coverage: { pincodes: 1200, zones: ['N1', 'W1'] },
  team: [{ name: 'Deepak', phone: '919811111111', scope: 'line', lineRole: 'primary', hasLogin: true }, { name: 'Anita', phone: '919800000001', scope: 'all', lineRole: null, hasLogin: false }],
  ...over,
});
const show = (l: Line, onChanged = vi.fn()) => render(<MemoryRouter><LineCard line={l} onChanged={onChanged} /></MemoryRouter>);

beforeEach(() => { post.mockReset(); patch.mockReset(); put.mockReset(); });
afterEach(cleanup);

const cell = (el: React.ReactElement) => render(el);

describe('LineCard', () => {
  it('lists people already added, with no way to add more', () => {
    show(line());
    expect(screen.getByText('Deepak').closest('li')!.textContent).toMatch(/primary/i);
    expect(screen.getByText('Anita').closest('li')!.textContent).toMatch(/all couriers/i);
    expect(screen.queryByRole('button', { name: /add person/i })).toBeNull();
  });

  it('shows no People row when nobody was added', () => {
    show(line({ team: [] }));
    expect(screen.queryByText('People')).toBeNull();
  });

  it('"New password" asks first (it signs the courier out), then shows the new login right there', async () => {
    post.mockResolvedValue({ data: { password: 'Xy12abCD' } });
    show(line());
    fireEvent.click(screen.getByRole('button', { name: /^new password$/i }));
    expect(screen.getByText(/signs out whoever is using this login/i)).toBeTruthy();
    expect(post).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: /create new password/i }));
    await waitFor(() => expect(post).toHaveBeenCalledWith(expect.stringContaining('/lines/L1/reset-password')));
    expect(await screen.findByText('Xy12abCD')).toBeTruthy();
    expect(screen.getByRole('button', { name: /copy login details/i })).toBeTruthy();
  });

  it('a courier with no pincodes offers only the upload', () => {
    cell(<PincodesCell line={line({ coverage: { pincodes: 0, zones: [] } })} onChanged={vi.fn()} />);
    expect(screen.getByText('Upload')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /download/i })).toBeNull();
  });

  it('a first serviceability sheet saves at once', async () => {
    put.mockResolvedValue({ data: { success: true, pincodes: 1, zones: ['N1'] } });
    cell(<PincodesCell line={line({ coverage: { pincodes: 0, zones: [] } })} onChanged={vi.fn()} />);
    vi.mocked(parseServiceabilitySheet).mockReturnValueOnce({ rows: [{ pincode: '110020', zone: 'N1', isOda: false }] });
    const file = new File([new Uint8Array([1])], 's.xlsx');
    Object.defineProperty(file, 'arrayBuffer', { value: async () => new ArrayBuffer(1) });
    fireEvent.change(screen.getByLabelText(/serviceability sheet/i), { target: { files: [file] } });
    await waitFor(() => expect(put).toHaveBeenCalled());
  });

  it('replacing a serviceability sheet asks first (old vs new count), then saves; a bad sheet shows why and saves nothing', async () => {
    put.mockReset();
    put.mockResolvedValue({ data: { success: true, pincodes: 2, zones: ['N1'] } });
    const onChanged = vi.fn();
    cell(<PincodesCell line={line()} onChanged={onChanged} />);
    vi.mocked(parseServiceabilitySheet).mockReturnValueOnce({ rows: [{ pincode: '110020', zone: 'N1', isOda: false }, { pincode: '201301', zone: 'N1', isOda: true }] });
    const file = new File([new Uint8Array([1, 2, 3])], 'serviceability.xlsx');
    Object.defineProperty(file, 'arrayBuffer', { value: async () => new ArrayBuffer(3) });
    fireEvent.change(screen.getByLabelText(/serviceability sheet/i), { target: { files: [file] } });
    expect(await screen.findByText(/replace 1,200 pincodes \(2 zones\) with 2 pincodes \(1 zones\)/i)).toBeTruthy();
    expect(screen.getByText(/1,198 fewer pincodes/i)).toBeTruthy();
    expect(put).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: /^replace$/i }));
    await waitFor(() => expect(put).toHaveBeenCalledWith(expect.stringContaining('/lines/L1/serviceability'), { service: [{ pincode: '110020', zone: 'N1', isOda: false }, { pincode: '201301', zone: 'N1', isOda: true }] }));
    await waitFor(() => expect(onChanged).toHaveBeenCalled());
    put.mockClear();
    vi.mocked(parseServiceabilitySheet).mockReturnValueOnce({ error: 'No pincodes found in the sheet.' });
    fireEvent.change(screen.getByLabelText(/serviceability sheet/i), { target: { files: [file] } });
    await waitFor(() => expect(vi.mocked(parseServiceabilitySheet)).toHaveBeenCalledTimes(2));
    expect(put).not.toHaveBeenCalled();
  });

  it('saves a tracking link once', async () => {
    patch.mockResolvedValue({ data: { success: true, trackingLink: 'https://t.example/{awb}' } });
    cell(<TrackingCell line={line()} onChanged={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: /^add$/i }));
    fireEvent.change(screen.getByLabelText(/tracking link/i), { target: { value: 'https://t.example/{awb}' } });
    fireEvent.click(screen.getByRole('button', { name: /^save$/i }));
    await waitFor(() => expect(patch).toHaveBeenCalledWith(expect.stringContaining('/lines/L1'), { trackingLink: 'https://t.example/{awb}' }));
  });
});
