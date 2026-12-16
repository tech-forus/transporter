import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import axios from 'axios';
import PriceCutPanel, { firstShare, MAX_CUT } from './PriceCutPanel';

vi.mock('axios');
const get = axios.get as unknown as ReturnType<typeof vi.fn>;
const curve = Array.from({ length: 101 }, (_, i) => (i < 50 ? 4 : 7)); // 4 of 10 now, 7 of 10 from 5.0%

afterEach(cleanup);
describe('PriceCutPanel', () => {
  it('maps a cut to the share of searches won, in 0.1% steps', () => {
    expect(firstShare({ searches: 10, curve }, 0)).toBe(40);
    expect(firstShare({ searches: 10, curve }, 4.9)).toBe(40);
    expect(firstShare({ searches: 10, curve }, 5)).toBe(70);
    expect(firstShare({ searches: 10, curve: null }, 5)).toBeNull();
  });
  it('caps the slider at 10% in 0.1 steps and reports the cut', async () => {
    get.mockResolvedValue({ data: { data: { searches: 10, curve } } });
    const onCut = vi.fn();
    render(<PriceCutPanel cut={5} onCut={onCut} onReset={() => {}} />);
    const slider = screen.getByLabelText(/cut zone rates/i) as HTMLInputElement;
    expect(slider.max).toBe(String(MAX_CUT)); expect(slider.step).toBe('0.1');
    await waitFor(() => expect(screen.getByText(/#1 in about 70%/)).toBeTruthy());
    expect(screen.getByText(/today 40%/)).toBeTruthy();
    fireEvent.change(slider, { target: { value: '6.3' } });
    expect(onCut).toHaveBeenCalledWith(6.3);
  });
  it('says so when there are too few searches, but the slider still works', async () => {
    get.mockResolvedValue({ data: { data: { searches: 3, curve: null } } });
    render(<PriceCutPanel cut={0} onCut={() => {}} onReset={() => {}} />);
    await waitFor(() => expect(screen.getByText(/Not enough searches/)).toBeTruthy());
    expect(screen.getByLabelText(/cut zone rates/i)).toBeTruthy();
  });
});
