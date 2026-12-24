import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import OdaPicker, { readOda, writeOda } from './OdaPicker';

afterEach(cleanup);

// V4 Cargo's ODA 1 / 2 / 3, as the guided onboarding reads them from the quotation.
const V4 = {
  type: 'per_kg_minimum', perKg: 3, minimum: 450, bothEnds: true,
  tiers: { '1': { type: 'per_kg_minimum', perKg: 3, minimum: 450 }, '2': { type: 'per_kg_minimum', perKg: 4, minimum: 1500 }, '3': { type: 'per_kg_minimum', perKg: 5, minimum: 3000 } },
};
const levels = (o: Record<string, any>) => Object.values(o.tiers as Record<string, any>).map((t) => `${t.perKg}/${t.minimum}`).join(' ');

// The saved odaCharges after the picker's last change, with every change applied to the picker like ChargesEditor does.
function mount() {
  const out: { last: ReturnType<typeof writeOda> | null } = { last: null };
  const onChange = vi.fn((s) => { out.last = writeOda(s); });
  render(<OdaPicker state={readOda(V4, undefined)} onChange={onChange} />);
  fireEvent.click(screen.getByText('Change'));
  return { out, box: () => screen.getByLabelText(/Different rates for ODA 1/) as HTMLInputElement };
}

describe('OdaPicker: "Different rates for ODA 1, 2 and 3"', () => {
  it('starts with the quotation levels 3/450, 4/1500, 5/3000', () => {
    const { box } = mount();
    expect(box().checked).toBe(true);
  });

  it('unticking then ticking again brings the levels back (it used to copy ODA 1 into all three)', () => {
    const { out, box } = mount();
    fireEvent.click(box());                       // untick
    expect(out.last!.odaCharges.tiers).toBeUndefined();
    fireEvent.click(box());                       // tick again
    expect(levels(out.last!.odaCharges)).toBe('3/450 4/1500 5/3000');
    expect(out.last!.odaCharges.bothEnds).toBe(true);
  });

  it('keeps levels the user edited, not just the original ones', () => {
    const { out, box } = mount();
    fireEvent.change(screen.getAllByRole('spinbutton')[2], { target: { value: '4.5' } }); // ODA 2 rate
    fireEvent.click(box()); fireEvent.click(box());
    expect(levels(out.last!.odaCharges)).toBe('3/450 4.5/1500 5/3000');
  });

  it('with no levels before, ticking still starts from the flat rule', () => {
    const out: { last: ReturnType<typeof writeOda> | null } = { last: null };
    render(<OdaPicker state={readOda({ type: 'per_kg_minimum', perKg: 3, minimum: 450 }, undefined)} onChange={(s) => { out.last = writeOda(s); }} />);
    fireEvent.click(screen.getByText('Change'));
    fireEvent.click(screen.getByLabelText(/Different rates for ODA 1/));
    expect(levels(out.last!.odaCharges)).toBe('3/450 3/450 3/450');
  });
});
