// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { pickRepresentativeSet } from './representativeSet';

const row = (kind: string, state: string, id = 1) => ({ id, kind, state });

describe('pickRepresentativeSet', () => {
  it('該当する state が無ければ null', () => {
    expect(pickRepresentativeSet([], 'complete')).toBeNull();
    expect(pickRepresentativeSet([row('images', 'pending')], 'complete')).toBeNull();
  });

  it('images を最優先する（並び順に依らない）', () => {
    const sets = [
      row('audio', 'complete', 1),
      row('images', 'complete', 2),
      row('text', 'complete', 3)
    ];
    expect(pickRepresentativeSet(sets, 'complete')?.id).toBe(2);
  });

  it('images が無ければ text → audio → video → other の順', () => {
    const sets = [
      row('other', 'complete', 1),
      row('video', 'complete', 2),
      row('audio', 'complete', 3)
    ];
    expect(pickRepresentativeSet(sets, 'complete')?.id).toBe(3);
    expect(
      pickRepresentativeSet([row('other', 'complete', 1), row('text', 'complete', 4)], 'complete')
        ?.id
    ).toBe(4);
  });

  it('state ごとに独立して選ぶ', () => {
    const sets = [row('images', 'complete', 1), row('audio', 'pending', 2)];
    expect(pickRepresentativeSet(sets, 'pending')?.id).toBe(2);
  });
});
