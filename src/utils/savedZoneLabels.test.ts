import { describe, it, expect, beforeEach } from 'vitest';
import { savedZoneLabels, saveZonePincodes } from './pricingDraft';

// The bug: "Zones added (8)" (pincode list, localStorage) shown under an empty "Choose the areas you serve first"
// (zone names, session storage only) after a new tab / restored browser.
describe('zone names after the tab\'s session storage is gone', () => {
  beforeEach(() => { localStorage.clear(); sessionStorage.clear(); });

  it('uses the saved rate table\'s labels (so its rates can be reused)', () => {
    localStorage.setItem('transporter_zone_rates', JSON.stringify({ labels: ['N1', 'N2'], matrix: [[12, 14], [0, 0]] }));
    saveZonePincodes([{ pincode: 110020, zone: 'N1', isOda: false }]);
    expect(savedZoneLabels()).toEqual(['N1', 'N2']);
  });

  it('falls back to the zones of the saved pincode list', () => {
    saveZonePincodes([{ pincode: 110020, zone: 'N1', isOda: false }, { pincode: 400001, zone: 'W1', isOda: false }, { pincode: 110021, zone: 'N1', isOda: true }]);
    expect(savedZoneLabels()).toEqual(['N1', 'W1']);
  });

  it('is null when nothing was saved, so the empty state is correct', () => {
    expect(savedZoneLabels()).toBeNull();
  });
});
