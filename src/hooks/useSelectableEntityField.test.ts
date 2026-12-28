import { renderHook, act } from '@testing-library/react';
import { describe, it, expect } from 'vitest';
import { useSelectableEntityField, isEntityFieldModified } from './useSelectableEntityField';

describe('useSelectableEntityField', () => {
  it('初期値を省略すると空文字と null で始まる', () => {
    const { result } = renderHook(() => useSelectableEntityField());
    expect(result.current.name).toBe('');
    expect(result.current.id).toBeNull();
  });

  it('初期値を渡すとその名前と id で始まる', () => {
    const { result } = renderHook(() => useSelectableEntityField('サークルA', 42));
    expect(result.current.name).toBe('サークルA');
    expect(result.current.id).toBe(42);
  });

  it('setName でテキストが変わり id は null になる', () => {
    const { result } = renderHook(() => useSelectableEntityField('サークルA', 42));
    act(() => result.current.setName('サークルB'));
    expect(result.current.name).toBe('サークルB');
    expect(result.current.id).toBeNull();
  });

  it('setName は1文字の変更でも id を捨てる', () => {
    const { result } = renderHook(() => useSelectableEntityField('サークルA', 42));
    act(() => result.current.setName('サークルAx'));
    expect(result.current.id).toBeNull();
  });

  it('select で名前と id が対でセットされる', () => {
    const { result } = renderHook(() => useSelectableEntityField());
    act(() => result.current.select({ id: 99, name: 'あかり' }));
    expect(result.current.name).toBe('あかり');
    expect(result.current.id).toBe(99);
  });

  it('select した後に setName すると id が落ちる', () => {
    const { result } = renderHook(() => useSelectableEntityField());
    act(() => result.current.select({ id: 99, name: 'あかり' }));
    expect(result.current.id).toBe(99);
    act(() => result.current.setName('あかりx'));
    expect(result.current.name).toBe('あかりx');
    expect(result.current.id).toBeNull();
  });

  it('reset で名前と id が対で戻る', () => {
    const { result } = renderHook(() => useSelectableEntityField('サークルA', 42));
    act(() => result.current.select({ id: 99, name: '別サークル' }));
    act(() => result.current.reset('サークルA', 42));
    expect(result.current.name).toBe('サークルA');
    expect(result.current.id).toBe(42);
  });

  it('reset は id に null も戻せる', () => {
    const { result } = renderHook(() => useSelectableEntityField('サークルA', 42));
    act(() => result.current.reset('手入力の名前', null));
    expect(result.current.name).toBe('手入力の名前');
    expect(result.current.id).toBeNull();
  });

  it('返り値の関数は再レンダーしても参照が安定している', () => {
    const { result, rerender } = renderHook(() => useSelectableEntityField());
    const first = {
      setName: result.current.setName,
      select: result.current.select,
      reset: result.current.reset
    };
    rerender();
    expect(result.current.setName).toBe(first.setName);
    expect(result.current.select).toBe(first.select);
    expect(result.current.reset).toBe(first.reset);
    // 状態が動いた後も関数の参照は変わらない
    act(() => result.current.select({ id: 7, name: 'なな' }));
    expect(result.current.setName).toBe(first.setName);
    expect(result.current.select).toBe(first.select);
    expect(result.current.reset).toBe(first.reset);
  });

  it('返り値オブジェクトは値が変わらない再レンダーでは同一参照になる', () => {
    const { result, rerender } = renderHook(() => useSelectableEntityField('あかり', 1));
    const first = result.current;
    rerender();
    expect(result.current).toBe(first);
    act(() => result.current.select({ id: 2, name: 'あおい' }));
    expect(result.current).not.toBe(first);
  });
});

describe('isEntityFieldModified', () => {
  it('名前も id も初期値と同じなら false', () => {
    expect(isEntityFieldModified({ name: 'あかり', id: 1 }, 'あかり', 1)).toBe(false);
  });

  it('名前が違えば true', () => {
    expect(isEntityFieldModified({ name: 'あおい', id: 1 }, 'あかり', 1)).toBe(true);
  });

  it('名前が同じでも id が違えば true（同名別人への差し替え）', () => {
    expect(isEntityFieldModified({ name: 'あかり', id: 2 }, 'あかり', 1)).toBe(true);
  });

  it('id が null に落ちただけでも true（手入力に戻した）', () => {
    expect(isEntityFieldModified({ name: 'あかり', id: null }, 'あかり', 1)).toBe(true);
  });

  it('初期値が null で現在も null なら false', () => {
    expect(isEntityFieldModified({ name: '', id: null }, '', null)).toBe(false);
  });
});
