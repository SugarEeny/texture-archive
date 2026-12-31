import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { useParentTags } from './useParentTags';

const tag = (id: number) => ({ id, name: `タグ${id}`, primaryParentTitle: null });
const setup = (...args: Parameters<typeof useParentTags>) =>
  renderHook(() => useParentTags(...args)).result;

describe('useParentTags', () => {
  it('選んだ順に並び、最初に選んだ親が主の親になる。同じ親は 1 回だけ', () => {
    const result = setup();
    act(() => result.current.addParent(tag(2)));
    act(() => result.current.addParent(tag(1)));
    act(() => result.current.addParent(tag(2)));
    expect(result.current.parents.map((t) => t.id)).toEqual([2, 1]);
    expect(result.current.primaryId).toBe(2);
  });

  it('主の親は選び直せて、外すと主の親は無しになる', () => {
    const result = setup();
    act(() => result.current.addParent(tag(1)));
    act(() => result.current.addParent(tag(2)));
    act(() => result.current.setPrimaryId(2));
    act(() => result.current.removeParent(1));
    expect(result.current.primaryId).toBe(2);
    act(() => result.current.addParent(tag(3)));
    act(() => result.current.removeParent(2));
    expect(result.current.primaryId).toBeNull();
    expect(result.current.parents.map((t) => t.id)).toEqual([3]);
  });

  it('主の親を決めていないタグの編集で親を足しても、勝手に主の親を決めない', () => {
    const result = setup([tag(1)], null);
    act(() => result.current.addParent(tag(2)));
    expect(result.current.primaryId).toBeNull();
  });
});
