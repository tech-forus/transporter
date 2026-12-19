import { describe, it, expect } from 'vitest';
import { parseOdaCell, isOdaColumn } from './odaCell';

describe('parseOdaCell', () => {
  it('plain yes/no', () => {
    expect(parseOdaCell('Yes')).toEqual({ isOda: true });
    expect(parseOdaCell(true)).toEqual({ isOda: true });
    expect(parseOdaCell(1)).toEqual({ isOda: true });
    expect(parseOdaCell('')).toEqual({ isOda: false });
    expect(parseOdaCell('No')).toEqual({ isOda: false });
    expect(parseOdaCell(0)).toEqual({ isOda: false });
  });
  it('levels from the list\'s own labels', () => {
    expect(parseOdaCell('ODA 1')).toEqual({ isOda: true, odaTier: 1 });
    expect(parseOdaCell('ODA-2')).toEqual({ isOda: true, odaTier: 2 });
    expect(parseOdaCell('oda3')).toEqual({ isOda: true, odaTier: 3 });
    expect(parseOdaCell('EDL2')).toEqual({ isOda: true, odaTier: 2 });
    expect(parseOdaCell('BHARAT 3')).toEqual({ isOda: true, odaTier: 3 });
    expect(parseOdaCell(2)).toEqual({ isOda: true, odaTier: 2 });
  });
  it('knows an ODA column header', () => {
    for (const h of ['oda', 'isoda', 'odatier', 'odalevel', 'odacategory']) expect(isOdaColumn(h)).toBe(true);
    for (const h of ['odacharges', 'price', 'zone']) expect(isOdaColumn(h)).toBe(false);
  });
});
