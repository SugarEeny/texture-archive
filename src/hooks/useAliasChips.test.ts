import { describe, it, expect } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { useAliasChips } from './useAliasChips';

describe('useAliasChips', () => {
  it('初期値が無ければ空で始まり、未変更なので送信内容を持たない', () => {
    const { result } = renderHook(() => useAliasChips());
    expect(result.current.aliases).toEqual([]);
    expect(result.current.isDirty).toBe(false);
    expect(result.current.submitAliases).toBeUndefined();
  });

  it('既存の別名を初期値として保持する', () => {
    const { result } = renderHook(() => useAliasChips(['さとうたろう', 'さとー']));
    expect(result.current.aliases).toEqual(['さとうたろう', 'さとー']);
    expect(result.current.isDirty).toBe(false);
  });

  it('入力を確定するとチップが増えて入力欄が空になる', () => {
    const { result } = renderHook(() => useAliasChips());
    act(() => result.current.setPending('さとうたろう'));
    act(() => result.current.addPending());
    expect(result.current.aliases).toEqual(['さとうたろう']);
    expect(result.current.pending).toBe('');
    expect(result.current.isDirty).toBe(true);
  });

  // Enter を押し忘れたまま保存ボタンを押しても入力が消えないことがこのフックの肝
  it('確定していない入力欄の文字列も送信内容に含まれる', () => {
    const { result } = renderHook(() => useAliasChips(['さとうたろう']));
    act(() => result.current.setPending('さとー'));
    expect(result.current.aliases).toEqual(['さとうたろう']);
    expect(result.current.isDirty).toBe(true);
    expect(result.current.submitAliases).toEqual(['さとうたろう', 'さとー']);
  });

  // サーバーは aliases 省略時に既存の別名へ触らない約束なので、未変更は undefined でなければならない
  it('別名を触っていなければ送信内容は undefined', () => {
    const { result } = renderHook(() => useAliasChips(['さとうたろう']));
    expect(result.current.submitAliases).toBeUndefined();
  });

  it('入力欄に空白だけ残っていても未変更のまま', () => {
    const { result } = renderHook(() => useAliasChips(['さとうたろう']));
    act(() => result.current.setPending('   '));
    expect(result.current.isDirty).toBe(false);
    expect(result.current.submitAliases).toBeUndefined();
  });

  it('既存と同じ別名を打ち直しても未変更のまま', () => {
    const { result } = renderHook(() => useAliasChips(['さとうたろう']));
    act(() => result.current.setPending('さとうたろう'));
    expect(result.current.isDirty).toBe(false);
    act(() => result.current.addPending());
    expect(result.current.aliases).toEqual(['さとうたろう']);
    expect(result.current.isDirty).toBe(false);
  });

  it('別名を削除すると送信内容から消える', () => {
    const { result } = renderHook(() => useAliasChips(['さとうたろう', 'さとー']));
    act(() => result.current.removeAlias('さとー'));
    expect(result.current.aliases).toEqual(['さとうたろう']);
    expect(result.current.submitAliases).toEqual(['さとうたろう']);
  });

  it('空入力の確定では何も増えない', () => {
    const { result } = renderHook(() => useAliasChips());
    act(() => result.current.setPending('   '));
    act(() => result.current.addPending());
    expect(result.current.aliases).toEqual([]);
    expect(result.current.pending).toBe('   ');
  });

  // ファイル名由来の文字列（macOS は NFD）を貼られても、保存されるタグ名と同じ NFC へ揃える
  it('NFD の入力は NFC へ揃えて確定する', () => {
    const nfc = 'バラード';
    const nfd = 'バラード'.normalize('NFD');
    // 前提: NFD リテラルが本当に NFC と別物であること
    expect(nfd).not.toBe(nfc);
    const { result } = renderHook(() => useAliasChips());
    act(() => result.current.setPending(nfd));
    act(() => result.current.addPending());
    expect(result.current.aliases).toEqual([nfc]);
  });

  it('入力途中の文字列は常に妥当（別名に形式の制約が無い）', () => {
    const { result } = renderHook(() => useAliasChips());
    expect(result.current.isValid).toBe(true);
    act(() => result.current.setPending('さと う'));
    expect(result.current.isValid).toBe(true);
  });

  it('resetAfterSubmit で初期状態へ戻る', () => {
    const { result } = renderHook(() => useAliasChips(['さとうたろう']));
    act(() => result.current.setPending('さとー'));
    act(() => result.current.addPending());
    act(() => result.current.resetAfterSubmit());
    expect(result.current.aliases).toEqual(['さとうたろう']);
    expect(result.current.pending).toBe('');
    expect(result.current.isDirty).toBe(false);
  });

  it('初期値はマウント時に確定し、以後の引数変化では動かない', () => {
    const { result, rerender } = renderHook(({ initial }) => useAliasChips(initial), {
      initialProps: { initial: ['さとうたろう'] as string[] }
    });
    rerender({ initial: ['べつのなまえ'] });
    expect(result.current.aliases).toEqual(['さとうたろう']);
    expect(result.current.isDirty).toBe(false);
  });
});
