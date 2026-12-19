import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import OrgTypeAndNetworks from './OrgTypeAndNetworks';

afterEach(cleanup);

describe('OrgTypeAndNetworks (asked on the Google profile step)', () => {
  it('offers no aggregator choice', () => {
    render(<OrgTypeAndNetworks networks={[]} onNetworks={() => {}} />);
    expect(screen.queryByRole('radio')).toBeNull();
    expect(screen.queryByText(/aggregator/i)).toBeNull();
    expect(screen.getByText(/logistics network/i)).toBeTruthy();
  });

  it('ticks and unticks networks; "Independent" is not offered', () => {
    const onNetworks = vi.fn();
    render(<OrgTypeAndNetworks networks={['Delhivery']} onNetworks={onNetworks} />);
    expect(screen.queryByText(/independent/i)).toBeNull();
    fireEvent.click(screen.getByRole('checkbox', { name: 'Blue Dart' }));
    expect(onNetworks).toHaveBeenLastCalledWith(['Delhivery', 'Blue Dart']);
    fireEvent.click(screen.getByRole('checkbox', { name: 'Delhivery' }));
    expect(onNetworks).toHaveBeenLastCalledWith([]);
  });
});
