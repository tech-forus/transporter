// A required charge the quotation states as 0 (no fuel surcharge) was read, so it shows as 0 and does not block Save.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import axios from 'axios';
import OnboardPage from './OnboardPage';

vi.mock('axios', () => ({ default: { defaults: {}, get: vi.fn(async () => ({ data: {} })), post: vi.fn() } }));
vi.mock('../hooks/useModalIframePin', () => ({ useModalIframePin: () => {} }));
afterEach(() => { cleanup(); sessionStorage.clear(); });

const partner = {
  name: 'V4', courier: 'V4', values: [], assumed: [], zoneRates: { A: { B: 10 } }, service: [], oda: {}, noPickup: 0, noDelivery: 0, quote: null,
  priceRate: { docketCharges: 0, fuel: 0, reversePickup: false },
};

describe('OnboardPage charges step', () => {
  it('shows a 0 read from the quotation as 0, and still wants GST when none was read', async () => {
    window.scrollTo = vi.fn();
    sessionStorage.setItem('fc_onboard_draft', JSON.stringify({ session: 's1', answers: {}, history: [] }));
    vi.mocked(axios.post).mockResolvedValue({ data: { session: 's1', result: { partners: [partner], notPriced: [], ignored: [] } } });
    render(<MemoryRouter><OnboardPage jumpTo={{ stage: 'charges', n: 1 }} /></MemoryRouter>);
    const field = async (label: string) => (await screen.findByText(label)).closest('tr')!.querySelector('input') as HTMLInputElement;
    expect((await field('Fuel Surcharge')).value).toBe('0');
    expect((await field('Docket Charges')).value).toBe('0');
    expect((await field('GST %')).value).toBe('');
  });
});
