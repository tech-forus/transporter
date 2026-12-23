import { describe, expect, it } from 'vitest';
import { inOrder, isAnswered, startAnswers } from './Questions';
import { share } from './TruckBar';
import type { JobQuestion } from './job';

const q = (id: string, x: Partial<JobQuestion>): JobQuestion => ({ id, title: id, options: [], typed: false, ...x });
const grid = q('states', { kind: 'grid', rows: [{ key: 'GOA', label: 'Goa', suggest: 'W2' }, { key: 'ASSAM', label: 'Assam', suggest: '' }] });
const picked = q('gst', { options: ['Yes', 'No'], suggested: 0 }), must = q('min', { options: ['No minimum'], typed: true, suggested: null }), nums = q('rates', { kind: 'numbers', rows: [{ key: 'N', label: 'North' }] });

describe('questions', () => {
  it('what only the carrier knows comes first, the filled-in list last', () => expect(inOrder([grid, picked, must, nums]).map((x) => x.id)).toEqual(['min', 'rates', 'gst', 'states']));
  it('never picks an answer we do not have', () => {
    const a = startAnswers([grid, picked, must, nums]);
    expect(a).toEqual({ states: { GOA: 'W2', ASSAM: '' }, gst: 0, rates: {} });
    expect([isAnswered(must, a.min), isAnswered(must, ' '), isAnswered(must, 0), isAnswered(nums, {}), isAnswered(nums, { N: '9' })]).toEqual([false, false, true, false, true]);
  });
  it('the truck moves forward and never claims to be done', () => { expect(share(0)).toBe(4); expect(share(30)).toBeGreaterThan(share(10)); expect(share(9999)).toBe(96); });
});
