import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import PickupReachCard from './PickupReachCard';

afterEach(cleanup);
const setup = () => {
  const onChange = vi.fn();
  // Like AddPrice: the pincode handed in falls back to the address pincode when the saved one is empty.
  render(<PickupReachCard addressPincode="412115" value={{ pincode: '412115', radiusKm: 0 }} onChange={onChange} zone="West-I"
    zones={['N1', 'W1']} pickupZones={[]} onPickupZonesChange={() => {}} />);
  fireEvent.click(screen.getByText('No, change it'));
  return { onChange, input: screen.getByLabelText('Pickup pincode') as HTMLInputElement };
};

describe('pickup pincode can be edited', () => {
  it('starts from the current pincode and can be cleared with backspace', () => {
    const { input } = setup();
    expect(input.value).toBe('412115');
    fireEvent.change(input, { target: { value: '41211' } });
    fireEvent.change(input, { target: { value: '' } });
    expect(input.value).toBe('');
  });
  it('only a full 6-digit pincode is saved', () => {
    const { input, onChange } = setup();
    fireEvent.change(input, { target: { value: '1100' } });
    expect(onChange).not.toHaveBeenCalled();
    fireEvent.change(input, { target: { value: '110020' } });
    expect(onChange).toHaveBeenCalledWith({ pincode: '110020', radiusKm: 0 });
  });
  it('no longer shows the switch-off hint or the "Where do you deliver?" block', () => {
    setup();
    expect(screen.queryByText(/switch a zone off/i)).toBeNull();
    expect(screen.queryByText('Where do you deliver?')).toBeNull();
  });
});
