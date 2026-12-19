import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import MyDocumentsSection from './MyDocumentsSection';

const kyc = vi.hoisted(() => ({ kycDone: false, openKyc: () => {} }));
vi.mock('./KycGate', () => ({ useKyc: () => kyc }));
afterEach(() => cleanup());

const show = (kycStatus: string, coi: boolean) => render(<MyDocumentsSection docs={{
  loading: false, error: null, refresh: vi.fn(),
  data: { kycStatus, accountType: 'business', documents: { aadhaar: null, selfie: null, businessPhotos: null }, needs: { coi, papers: true }, vehicles: [], drivers: [], rateFiles: [] },
}} />);

describe('MyDocumentsSection', () => {
  it('lists every paper with one Add documents button before the first submission', () => {
    show('not_started', false);
    for (const t of ['Aadhaar card', 'PAN card', 'Live selfie', 'Office / warehouse photos', 'Cancelled cheque', 'GST certificate', 'Rent agreement / ownership proof']) expect(screen.getByText(t)).toBeTruthy();
    expect(screen.queryByText('Certificate of incorporation')).toBeNull();
    expect(screen.getByRole('button', { name: /add documents/i })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /^upload$/i })).toBeNull();
  });
  it('lets a submitted account upload a missing paper, and asks companies for the COI', () => {
    kyc.kycDone = true;
    show('verified', true);
    expect(screen.getByText('Certificate of incorporation')).toBeTruthy();
    expect(screen.getAllByRole('button', { name: /upload/i })).toHaveLength(8);
  });
});
