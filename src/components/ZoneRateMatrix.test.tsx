// The single-origin rates read as one table: a column per zone with its rate, pincodes and ODA count.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import ZoneRateMatrix from './ZoneRateMatrix';

afterEach(cleanup);

describe('ZoneRateMatrix with one pickup zone', () => {
  it('shows each zone with its rate and counts, and edits the right cell', () => {
    const onChange = vi.fn();
    render(<ZoneRateMatrix title="Zone-to-Zone Rates" zoneLabels={['A', 'B']} zoneRates={[[12, 14], [0, 0]]} onRatesChange={onChange} originZone="A"
      pincodeData={[{ pincode: 1, zone: 'B', isOda: true }, { pincode: 2, zone: 'B', isOda: false }, { pincode: 3, zone: 'B', isOda: false }]} />);
    expect(screen.getByText('Rates from A, ₹ per kg')).toBeTruthy();
    const b = screen.getByLabelText('Rate from A to B').closest('label')!;
    expect(b.textContent).toBe('B');
    fireEvent.click(screen.getAllByRole('button', { name: /pincodes & oda/i })[0]);
    expect(b.textContent).toBe('B3 pins1 ODA');
    fireEvent.change(screen.getByLabelText('Rate from A to B'), { target: { value: '15' } });
    expect(onChange).toHaveBeenCalledWith([[12, 15], [0, 0]]);
    screen.getByLabelText('Rate from A to A').focus();
    fireEvent.keyDown(screen.getByLabelText('Rate from A to A'), { key: 'Enter' });
    expect(document.activeElement).toBe(screen.getByLabelText('Rate from A to B'));
  });
});
