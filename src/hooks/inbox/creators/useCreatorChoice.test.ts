import { describe, expect, it } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { createMockCreatorInboxItem as mk } from '../../../test-utils/mockCreatorInboxItem';
import { useCreatorChoice } from './useCreatorChoice';

const remembered = { creator: { id: 5, name: 'x' }, match: 'remembered' as const };

describe('useCreatorChoice', () => {
  it('既定は覚えた対応 / 名前一致。人は選んでいない', () => {
    const { result } = renderHook(() => useCreatorChoice(mk(remembered)));
    expect(result.current.selectedCreatorId).toBe(5);
    expect(result.current.pickedCreatorId).toBeUndefined();
    expect(result.current.changed).toBe(false);
  });

  it('名前の一致が既定のときは、確定すると対応を覚えるので changed', () => {
    const { result } = renderHook(() =>
      useCreatorChoice(mk({ creator: { id: 5, name: 'x' }, match: 'name' }))
    );
    expect(result.current.selectedCreatorId).toBe(5);
    expect(result.current.changed).toBe(true);
  });

  it('サーバーが決めていなければ、候補が 1 件でも既定にしない', () => {
    const { result } = renderHook(() =>
      useCreatorChoice(mk({ creatorCandidates: [{ id: 8, name: 'y' }] as never }))
    );
    expect(result.current.selectedCreatorId).toBeNull();
  });

  it('決まらなければ null', () => {
    const { result } = renderHook(() => useCreatorChoice(mk()));
    expect(result.current.selectedCreatorId).toBeNull();
    expect(result.current.changed).toBe(false);
  });

  it('選び直すと pickedCreatorId が立ち、changed になる', () => {
    const { result } = renderHook(() => useCreatorChoice(mk(remembered)));
    act(() => result.current.choose(9));
    expect(result.current.selectedCreatorId).toBe(9);
    expect(result.current.pickedCreatorId).toBe(9);
    expect(result.current.changed).toBe(true);
  });

  it('既定と同じ人を選んでも pickedCreatorId は立たない', () => {
    const { result } = renderHook(() => useCreatorChoice(mk(remembered)));
    act(() => result.current.choose(5));
    expect(result.current.pickedCreatorId).toBeUndefined();
    expect(result.current.changed).toBe(false);
  });

  it('null を選ぶと選んでいない状態（pickedCreatorId は undefined のまま）', () => {
    const { result } = renderHook(() => useCreatorChoice(mk(remembered)));
    act(() => result.current.choose(null));
    expect(result.current.selectedCreatorId).toBeNull();
    expect(result.current.pickedCreatorId).toBeUndefined();
    expect(result.current.changed).toBe(false);
  });

  it('別のクリエイターに切り替えたら選択は無視される', () => {
    const { result, rerender } = renderHook(({ item }) => useCreatorChoice(item), {
      initialProps: { item: mk({ ...remembered, externalId: 'a' }) }
    });
    act(() => result.current.choose(9));
    rerender({ item: mk({ externalId: 'b' }) });
    expect(result.current.selectedCreatorId).toBeNull();
    expect(result.current.pickedCreatorId).toBeUndefined();
  });

  it('item が null なら何も選ばない', () => {
    const { result } = renderHook(() => useCreatorChoice(null));
    expect(result.current.selectedCreatorId).toBeNull();
  });
});
