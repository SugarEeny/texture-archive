import { describe, expect, it } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { useMasterFilter } from './useMasterFilter';
import type { MasterFilterDef } from '../utils/masterFilter/types';

/** テスト用の最小フィクスチャ型 */
interface Item {
  id: string;
  roles: string[];
}

const items: readonly Item[] = [
  { id: '1', roles: ['illustrator'] },
  { id: '2', roles: ['writer'] },
  { id: '3', roles: ['illustrator', 'writer'] }
];

const rolesDef: MasterFilterDef<Item> = {
  kind: 'multi',
  key: 'roles',
  label: '役割',
  options: [
    { id: 'illustrator', label: 'イラスト' },
    { id: 'writer', label: '作家' }
  ],
  resolveLabel: (id) => (id === 'illustrator' ? 'イラスト' : id === 'writer' ? '作家' : null),
  valuesOf: (item) => item.roles
};

const defs: readonly MasterFilterDef<Item>[] = [rolesDef];

describe('useMasterFilter', () => {
  it('初期状態は未指定で items をそのまま（同じ参照で）返す', () => {
    const { result } = renderHook(() => useMasterFilter(items, defs));
    expect(result.current.values).toEqual({});
    expect(result.current.activeCount).toBe(0);
    expect(result.current.chips).toEqual([]);
    expect(result.current.filtered).toBe(items);
  });

  it('setValue で条件をセットすると filtered / activeCount / chips が更新される', () => {
    const { result } = renderHook(() => useMasterFilter(items, defs));
    act(() => {
      result.current.setValue('roles', { kind: 'multi', ids: ['illustrator'] });
    });
    expect(result.current.values).toEqual({ roles: { kind: 'multi', ids: ['illustrator'] } });
    expect(result.current.activeCount).toBe(1);
    expect(result.current.filtered.map((item) => item.id)).toEqual(['1', '3']);
    expect(result.current.chips).toEqual([{ key: 'roles', label: '役割: イラスト' }]);
  });

  it('toggleMulti は未選択の id を追加する', () => {
    const { result } = renderHook(() => useMasterFilter(items, defs));
    act(() => {
      result.current.toggleMulti('roles', 'illustrator');
    });
    expect(result.current.values).toEqual({ roles: { kind: 'multi', ids: ['illustrator'] } });
    expect(result.current.activeCount).toBe(1);
  });

  it('toggleMulti は選択済みの id を外す。最後の1つを外すとキーが消えて activeCount が減る', () => {
    const { result } = renderHook(() => useMasterFilter(items, defs));
    act(() => {
      result.current.toggleMulti('roles', 'illustrator');
    });
    act(() => {
      result.current.toggleMulti('roles', 'writer');
    });
    expect(result.current.values.roles).toEqual({ kind: 'multi', ids: ['illustrator', 'writer'] });
    act(() => {
      result.current.toggleMulti('roles', 'illustrator');
    });
    expect(result.current.values.roles).toEqual({ kind: 'multi', ids: ['writer'] });
    act(() => {
      result.current.toggleMulti('roles', 'writer');
    });
    expect(result.current.values).toEqual({});
    expect(result.current.activeCount).toBe(0);
  });

  it('toggleMulti の exclude は除外へ入れ、もう一度で外す', () => {
    const { result } = renderHook(() => useMasterFilter(items, defs));
    act(() => result.current.toggleMulti('roles', 'writer', 'exclude'));
    expect(result.current.filtered.map((item) => item.id)).toEqual(['1']);
    expect(result.current.activeCount).toBe(1);
    act(() => result.current.toggleMulti('roles', 'writer', 'exclude'));
    expect(result.current.values).toEqual({});
  });

  it('含むと除外の両方には入らない（反対側へ移る）', () => {
    const { result } = renderHook(() => useMasterFilter(items, defs));
    act(() => result.current.toggleMulti('roles', 'writer'));
    act(() => result.current.toggleMulti('roles', 'writer', 'exclude'));
    expect(result.current.values.roles).toEqual({ kind: 'multi', ids: [], excludeIds: ['writer'] });
    act(() => result.current.toggleMulti('roles', 'writer', 'include'));
    expect(result.current.values.roles).toEqual({ kind: 'multi', ids: ['writer'] });
  });

  it('候補の付け外しで AND の指定は変わらない', () => {
    const { result } = renderHook(() => useMasterFilter(items, defs));
    act(() => result.current.setValue('roles', { kind: 'multi', ids: [], match: 'and' }));
    expect(result.current.activeCount).toBe(0);
    act(() => result.current.toggleMulti('roles', 'illustrator'));
    act(() => result.current.toggleMulti('roles', 'writer'));
    expect(result.current.filtered.map((item) => item.id)).toEqual(['3']);
  });

  it('clear は含む・除外のチップごとに片方だけ消す', () => {
    const both = { kind: 'multi', ids: ['illustrator'], excludeIds: ['writer'] } as const;
    const { result } = renderHook(() => useMasterFilter(items, defs));
    act(() => result.current.setValue('roles', both));
    act(() => result.current.clear('roles', true));
    expect(result.current.values.roles).toEqual({ kind: 'multi', ids: ['illustrator'] });
    act(() => result.current.setValue('roles', both));
    act(() => result.current.clear('roles'));
    expect(result.current.values.roles).toEqual({ kind: 'multi', ids: [], excludeIds: ['writer'] });
  });

  it('clear は指定したキーだけ消す', () => {
    const { result } = renderHook(() => useMasterFilter(items, defs));
    act(() => {
      result.current.setValue('roles', { kind: 'multi', ids: ['illustrator'] });
    });
    act(() => {
      result.current.clear('roles');
    });
    expect(result.current.values).toEqual({});
    expect(result.current.filtered).toBe(items);
  });

  it('clearAll はすべてのキーを消す', () => {
    const { result } = renderHook(() => useMasterFilter(items, defs));
    act(() => {
      result.current.setValue('roles', { kind: 'multi', ids: ['illustrator'] });
    });
    act(() => {
      result.current.clearAll();
    });
    expect(result.current.values).toEqual({});
    expect(result.current.activeCount).toBe(0);
  });

  it('items / defs / values が同じなら filtered は再レンダーしても同じ参照', () => {
    const { result, rerender } = renderHook(() => useMasterFilter(items, defs));
    const first = result.current.filtered;
    rerender();
    expect(result.current.filtered).toBe(first);
  });

  it('setValue / toggleMulti / clear / clearAll の関数参照は再レンダーで変わらない', () => {
    const { result, rerender } = renderHook(() => useMasterFilter(items, defs));
    const before = {
      setValue: result.current.setValue,
      toggleMulti: result.current.toggleMulti,
      clear: result.current.clear,
      clearAll: result.current.clearAll
    };
    rerender();
    expect(result.current.setValue).toBe(before.setValue);
    expect(result.current.toggleMulti).toBe(before.toggleMulti);
    expect(result.current.clear).toBe(before.clear);
    expect(result.current.clearAll).toBe(before.clearAll);
  });
});
