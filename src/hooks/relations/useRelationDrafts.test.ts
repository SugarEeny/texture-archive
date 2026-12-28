import { describe, it, expect } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useRelationDrafts } from './useRelationDrafts';
import { duplicateRelationReason } from './relationDrafts';
import { externalDto, ownedDto, work } from './relationDraftFixtures';
import type { RelationValue } from '../../types/contentRelation';

const value: RelationValue = {
  role: 'related',
  note: null,
  work: work(30, '番外編'),
  external: null
};
const setup = () => renderHook(() => useRelationDrafts());

describe('useRelationDrafts', () => {
  it('追加して保存前に消すと、差分は残らない', () => {
    const { result } = setup();
    act(() => result.current.add(value));
    expect(result.current.changes?.add).toHaveLength(1);
    act(() => result.current.remove(result.current.items[0]!.key));
    expect(result.current.items).toEqual([]);
    expect(result.current.changes).toBeUndefined();
  });

  it('init した値を基準にし、変えて元に戻すと差分なし', () => {
    const { result } = setup();
    act(() => result.current.init([ownedDto, externalDto]));
    expect(result.current.items.map((i) => i.id)).toEqual([1, 2]);
    expect(result.current.changes).toBeUndefined();
    const { key, value: before } = result.current.items[0]!;
    act(() => result.current.update(key, { ...before, role: 'related' }));
    expect(result.current.changes).toEqual({ update: [{ id: 1, role: 'related' }] });
    act(() => result.current.update(key, before));
    expect(result.current.changes).toBeUndefined();
  });

  it('revert は init の状態へ、reset は空へ戻す', () => {
    const { result } = setup();
    act(() => result.current.init([ownedDto]));
    act(() => result.current.add(value));
    act(() => result.current.revert());
    expect(result.current.items).toHaveLength(1);
    expect(result.current.changes).toBeUndefined();
    act(() => result.current.reset());
    expect(result.current.items).toEqual([]);
    expect(result.current.changes).toBeUndefined();
  });

  it('restore は持ち越した下書きを追加ぶんとして戻す', () => {
    const first = setup();
    act(() => first.result.current.add(value));
    const next = setup();
    act(() => next.result.current.restore(first.result.current.items));
    act(() => next.result.current.add({ ...value, work: work(31, '別') }));
    expect(new Set(next.result.current.items.map((i) => i.key)).size).toBe(2);
    expect(next.result.current.changes?.add).toHaveLength(2);
  });
});

describe('duplicateRelationReason', () => {
  const items = [{ key: 'a', id: null, value: externalDto }];

  it('同じページを指す URL は 2 回結べない（表記の違いは無視）', () => {
    const same: RelationValue = {
      role: 'full',
      note: null,
      work: null,
      external: { title: '別名', url: 'https://www.example.com/2/', host: 'example.com' }
    };
    expect(duplicateRelationReason(same, items)).toBe('この URL はすでに関連付けています');
    expect(duplicateRelationReason(value, items)).toBeNull();
  });

  it('同じ作品は 2 回結べない', () => {
    const owned = [{ key: 'b', id: null, value }];
    expect(duplicateRelationReason({ ...value, role: 'full' }, owned)).toBe(
      'この作品はすでに関連付けています'
    );
  });
});
