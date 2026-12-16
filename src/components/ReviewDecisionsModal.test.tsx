import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import ReviewDecisionsModal, { valueChips } from './ReviewDecisionsModal';

const items = [
  { field: 'priceRate.rovCharges.basis', quote: 'FOV will be minimum 75/- or 0.2%', reason: 'x' },
  { field: 'priceRate.minWeight', quote: 'Minimum Chargeable weights 100kg by train, Surface, 25kg and by air 10kg per docket.', reason: 'x' },
  { field: 'service area', quote: '13408 pincodes in your list', reason: 'x' },
];
const setup = () => {
  const a = { minWeight: 25, rovBasis: undefined, setRovBasis: vi.fn(), setMinWeight: vi.fn(), openZones: vi.fn(), openTable: vi.fn() };
  const onResolve = vi.fn(); const onClose = vi.fn();
  render(<ReviewDecisionsModal items={items} actions={a as any} onResolve={onResolve} onClose={onClose} />);
  return { a, onResolve, onClose };
};

afterEach(cleanup);
describe('things to check as decisions', () => {
  it('asks one question per point', () => {
    setup();
    expect(screen.getByText('3 quick checks')).toBeTruthy();
    expect(screen.getByText('Your ROV / FOV percentage is taken on:')).toBeTruthy();
    expect(screen.getByText('Do you deliver to these pincodes?')).toBeTruthy();
  });
  it('ROV answer is applied and the point is closed', () => {
    const { a, onResolve } = setup();
    fireEvent.click(screen.getByText('Freight amount'));
    expect(a.setRovBasis).toHaveBeenCalledWith('freight');
    expect(onResolve).toHaveBeenCalledWith(items[0]);
  });
  it('minimum weight offers the weights found in the document', () => {
    const { a, onResolve } = setup();
    ['10 kg', '25 kg', '100 kg'].forEach((l) => expect(screen.getByText(l)).toBeTruthy());
    fireEvent.click(screen.getByText('100 kg'));
    expect(a.setMinWeight).toHaveBeenCalledWith(100);
    expect(onResolve).toHaveBeenCalledWith(items[1]);
  });
  it('"add to a zone" closes the point and opens the zone picker; "leave out" only closes it', () => {
    const { a, onResolve } = setup();
    fireEvent.click(screen.getByText('No, leave them out'));
    expect(a.openZones).not.toHaveBeenCalled();
    expect(onResolve).toHaveBeenCalledWith(items[2]);
    fireEvent.click(screen.getByText('Yes, add them to a zone'));
    expect(a.openZones).toHaveBeenCalled();
  });
});

describe('figures found in the document', () => {
  it('pulls rupee, percent, kg and pincode figures out of the quote', () => {
    expect(valueChips('FOV will be minimum 75/- or 0.2% whichever will be higher.')).toEqual(['₹75', '0.2%']);
    expect(valueChips('we will charge GST 18% on Invoice')).toEqual(['18%']);
    expect(valueChips('Minimum Chargeable weights 100kg by train, 25kg and by air 10kg per docket.')).toEqual(['100 kg', '25 kg', '10 kg']);
    expect(valueChips('13408 pincodes in your list')).toEqual(['13,408 pincodes']);
    expect(valueChips('Rs. 1,250 per docket')).toEqual(['₹1,250']);
  });
  it('shows them as chips in the table row', () => {
    setup();
    expect(screen.getByText('₹75')).toBeTruthy();
    expect(screen.getByText('0.2%')).toBeTruthy();
  });
});
