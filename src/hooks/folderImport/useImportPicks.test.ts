import { describe, it, expect } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { makeImportItem } from '../../test-utils/folderImportFixtures';
import { useImportPicks } from './useImportPicks';

const waiting = makeImportItem({ id: 1, matchKind: 'waiting' });
const none = makeImportItem({ id: 2, matchKind: 'none' });
const similar = makeImportItem({ id: 3, matchKind: 'similar' });

describe('useImportPicks', () => {
  it('1 件ずつ選び、区分ごとの件数を付けて渡す', () => {
    const { result } = renderHook(() => useImportPicks());
    for (const item of [waiting, none, similar, none]) act(() => result.current.toggle(item));
    expect(result.current.count).toBe(2);
    expect(result.current.isPicked(none)).toBe(false);
    expect(result.current.toSelection()).toEqual({
      selection: { ids: [1, 3] },
      expected: { waiting: 1, similar: 1 }
    });
  });

  it('区分まるごとは、読み込んでいない行も数に入れる。1 行外すと全部外れる', () => {
    const { result } = renderHook(() => useImportPicks());
    act(() => result.current.toggle(none));
    act(() => result.current.pickAll({ kind: 'waiting', q: '', scanId: null, count: 2140 }));
    expect(result.current.count).toBe(2140);
    const decided = makeImportItem({ id: 4, matchKind: 'waiting', decision: 'skip' });
    expect([waiting, none, decided].map(result.current.isPicked)).toEqual([true, false, false]);
    expect(result.current.toSelection()).toEqual({
      selection: { kind: 'waiting' },
      expected: { waiting: 2140 }
    });
    act(() => result.current.toggle(waiting));
    expect(result.current.count).toBe(0);
  });
});
