// Rates with nothing saved goes straight to the upload screen, not to an empty "No rates saved yet" page.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import axios from 'axios';
import RatesPage from './RatesPage';

vi.mock('axios');
vi.mock('../hooks/useAuth', () => ({ useAuth: () => ({ user: { _id: 't1' } }) }));
vi.mock('../hooks/useReportIframeHeight', () => ({ useReportIframeHeight: () => {} }));
afterEach(cleanup);

const account = (me: object) => vi.mocked(axios.get).mockImplementation(async (url: string) => ({
  data: url.endsWith('/auth/me') ? { transporter: me } : url.includes('/price/') ? { data: null } : { data: {} },
}));
const open = () => render(
  <MemoryRouter initialEntries={['/profile/rates']}>
    <Routes>
      <Route path="/profile/rates" element={<RatesPage />} />
      <Route path="/addprice" element={<p>upload screen</p>} />
    </Routes>
  </MemoryRouter>,
);

describe('RatesPage with no rates', () => {
  it('sends an invited transporter to the upload screen', async () => {
    account({ origin: 'shipper_referral' });
    open();
    expect(await screen.findByText('upload screen')).toBeTruthy();
  });
  it('keeps a legacy carrier, whose rates live elsewhere, on the page', async () => {
    account({});
    open();
    expect(await screen.findByText('No rates saved yet')).toBeTruthy();
  });
});
