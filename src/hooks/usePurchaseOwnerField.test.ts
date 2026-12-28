import { describe, it, expect } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { usePurchaseOwnerField } from './usePurchaseOwnerField';

describe('usePurchaseOwnerField', () => {
  it('既定はサークルで両側とも空', () => {
    const { result } = renderHook(() => usePurchaseOwnerField());
    expect(result.current.value).toEqual({
      kind: 'publisher',
      publisher: { name: '', id: null },
      author: { name: '', id: null }
    });
  });

  it('種類を切り替えても、それぞれの値を覚えている', () => {
    const { result } = renderHook(() => usePurchaseOwnerField());
    act(() => result.current.selectPublisher({ id: 3, name: 'ねこみみ工房' }));
    act(() => result.current.setKind('author'));
    expect(result.current.value.kind).toBe('author');
    expect(result.current.value.author).toEqual({ name: '', id: null });
    act(() => result.current.setKind('publisher'));
    expect(result.current.value.publisher).toEqual({ name: 'ねこみみ工房', id: 3 });
  });

  it('作者側の書き口は種類も作者へ切り替える（取り込み・引き継ぎがそのまま作者側に入る）', () => {
    const { result } = renderHook(() => usePurchaseOwnerField());
    act(() => result.current.selectPurchaseAuthor({ id: 7, name: 'Mika Aoyama' }));
    expect(result.current.value.kind).toBe('author');
    expect(result.current.value.author).toEqual({ name: 'Mika Aoyama', id: 7 });
    act(() => result.current.setPurchaseAuthorName('しろくま'));
    // 手で書き換えたら id は捨てる（useSelectableEntityField と同じ規則）
    expect(result.current.value.author).toEqual({ name: 'しろくま', id: null });
  });

  it('サークル側の書き口は種類もサークルへ切り替える', () => {
    const { result } = renderHook(() => usePurchaseOwnerField());
    act(() => result.current.setKind('author'));
    act(() => result.current.setPublisherName('青い鳥文庫'));
    expect(result.current.value.kind).toBe('publisher');
    expect(result.current.value.publisher).toEqual({ name: '青い鳥文庫', id: null });
    act(() => result.current.setKind('author'));
    act(() => result.current.selectPublisher({ id: 3, name: 'ねこみみ工房' }));
    expect(result.current.value.kind).toBe('publisher');
  });

  it('reset は種類とその側の値を 1 単位で戻し、もう片方を空にする（編集の初期値 / リセット）', () => {
    const { result } = renderHook(() => usePurchaseOwnerField());
    act(() => result.current.selectPublisher({ id: 3, name: 'ねこみみ工房' }));
    act(() => result.current.reset({ kind: 'author', name: 'Mika Aoyama', id: 7 }));
    expect(result.current.value).toEqual({
      kind: 'author',
      publisher: { name: '', id: null },
      author: { name: 'Mika Aoyama', id: 7 }
    });
  });

  it('作者の初期値を渡すと最初から作者側に入る（effect で reset しない）', () => {
    const { result } = renderHook(() =>
      usePurchaseOwnerField({ kind: 'author', name: '月影', id: 10 })
    );
    expect(result.current.value).toEqual({
      kind: 'author',
      publisher: { name: '', id: null },
      author: { name: '月影', id: 10 }
    });
  });

  it('サークルの初期値も同様', () => {
    const { result } = renderHook(() =>
      usePurchaseOwnerField({ kind: 'publisher', name: 'ねこ', id: 2 })
    );
    expect(result.current.value.kind).toBe('publisher');
    expect(result.current.value.publisher).toEqual({ name: 'ねこ', id: 2 });
    expect(result.current.value.author).toEqual({ name: '', id: null });
  });
});
