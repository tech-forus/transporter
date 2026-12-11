import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import axios from 'axios';
import ReferralBanner from './ReferralBanner';

vi.mock('axios');
const get = vi.mocked(axios.get);

const renderOpen = async (search = '?ref=ABC12345') => {
  get.mockResolvedValue({ data: { valid: true, inviterName: 'Forus Intelligence Labs' } });
  window.history.pushState({}, '', `/transporter-signup${search}`);
  render(<ReferralBanner />);
  fireEvent.click(await screen.findByRole('button', { name: /what to keep ready/i })); // no auto-open: the bar's button opens it
  await screen.findByRole('dialog');
};

beforeEach(() => { get.mockReset(); localStorage.clear(); });
afterEach(() => cleanup());

describe('ReferralBanner checklist', () => {
  it('shows a short static list split into sign-up and later, with no Individual tab or slideshow', async () => {
    await renderOpen();
    expect(screen.getByText(/for sign-up \(now\)/i)).toBeTruthy();
    expect(screen.getByText(/after sign-up \(later\)/i)).toBeTruthy();
    expect(screen.getByText('GST number')).toBeTruthy();
    expect(screen.queryByRole('tab')).toBeNull();
    expect(screen.queryByText(/individual/i)).toBeNull();
  });

  it('hides the rate contract line for an aggregator', async () => {
    await renderOpen('?ref=ABC12345&type=aggregator');
    expect(screen.queryByText(/rate contract/i)).toBeNull();
  });

  it('closes from the start button', async () => {
    await renderOpen();
    fireEvent.click(screen.getByRole('button', { name: /start sign-up/i }));
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});
