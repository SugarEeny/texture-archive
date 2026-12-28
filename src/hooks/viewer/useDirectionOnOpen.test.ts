import { describe, it, expect, vi } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useDirectionOnOpen } from './useDirectionOnOpen';
import type { ViewerDirection } from '../../types/viewer';
import type { DirectionSource } from './directionOnOpen';

type Props = {
  contentId: number;
  dbDirection: 'rtl' | 'ltr' | null | undefined;
  cbzDirection: 'rtl' | null;
  cbzLoaded: boolean;
  userDirection: ViewerDirection;
  savedPolicy: DirectionSource;
};

function setup(over: Partial<Props> = {}) {
  const onApply = vi.fn();
  const persistPolicy = vi.fn();
  const initial: Props = {
    contentId: 1,
    dbDirection: null,
    cbzDirection: null,
    cbzLoaded: true,
    userDirection: 'ltr',
    savedPolicy: 'user',
    ...over
  };
  const hook = renderHook(
    (props: Props) => useDirectionOnOpen({ ...props, onApply, persistPolicy }),
    { initialProps: initial }
  );
  return { ...hook, onApply, persistPolicy, initial };
}

describe('useDirectionOnOpen', () => {
  it('作品の値が無ければユーザー設定を一度だけ適用し、提案は出さない', () => {
    const { result, rerender, onApply, initial } = setup();
    rerender(initial);
    expect(onApply).toHaveBeenCalledExactlyOnceWith('ltr');
    expect(result.current.suggestion).toBeNull();
  });

  it('ポリシーが user で作品の値がユーザー設定と違えば、ユーザー設定を適用して提案を出す', () => {
    const { result, onApply } = setup({ dbDirection: 'rtl' });
    expect(onApply).toHaveBeenCalledExactlyOnceWith('ltr');
    expect(result.current.suggestion).toEqual({ contentId: 1, direction: 'rtl' });
  });

  it('作品の値がユーザー設定と同じなら提案は出さない', () => {
    const { result } = setup({ dbDirection: 'ltr' });
    expect(result.current.suggestion).toBeNull();
  });

  it('ポリシーが content なら作品の値を適用し、提案は出さない', () => {
    const { result, onApply } = setup({ dbDirection: 'rtl', savedPolicy: 'content' });
    expect(onApply).toHaveBeenCalledExactlyOnceWith('rtl');
    expect(result.current.suggestion).toBeNull();
  });

  it('DB が未設定の間は cbz の読み込みを待ち、完了してから決める', () => {
    const { result, rerender, onApply, initial } = setup({ cbzLoaded: false });
    expect(onApply).not.toHaveBeenCalled();

    rerender({ ...initial, cbzLoaded: true, cbzDirection: 'rtl' });
    expect(onApply).toHaveBeenCalledExactlyOnceWith('ltr');
    expect(result.current.suggestion).toEqual({ contentId: 1, direction: 'rtl' });
  });

  it('DB に値があれば cbz を待たずに決める（DB > cbz）', () => {
    const { onApply } = setup({ dbDirection: 'ltr', cbzLoaded: false, savedPolicy: 'content' });
    expect(onApply).toHaveBeenCalledExactlyOnceWith('ltr');
  });

  // ユーザーがビューア内で方向を変えた後に上書きし返さない
  it('ユーザー設定が後から変わっても同じ作品では再適用しない', () => {
    const { rerender, onApply, initial } = setup();
    rerender({ ...initial, userDirection: 'rtl' });
    expect(onApply).toHaveBeenCalledTimes(1);
  });

  it('作品が切り替わったら決め直す（前の作品で「今回だけ」を選んでいてもユーザー設定へ戻る）', () => {
    const { result, rerender, onApply, initial } = setup({ dbDirection: 'rtl' });
    act(() => result.current.acceptOnce());
    expect(onApply).toHaveBeenLastCalledWith('rtl');

    rerender({ ...initial, contentId: 2, dbDirection: null });
    expect(onApply).toHaveBeenLastCalledWith('ltr');
    expect(result.current.suggestion).toBeNull();
  });

  it('acceptOnce は提案の方向を適用して提案を消す', () => {
    const { result, onApply } = setup({ dbDirection: 'rtl' });
    act(() => result.current.acceptOnce());
    expect(onApply).toHaveBeenLastCalledWith('rtl');
    expect(result.current.suggestion).toBeNull();
  });

  it('acceptForSession は適用したうえで、次の作品では作品の値を自動で適用する', () => {
    const { result, rerender, onApply, persistPolicy, initial } = setup({ dbDirection: 'rtl' });
    act(() => result.current.acceptForSession());
    expect(onApply).toHaveBeenLastCalledWith('rtl');
    expect(persistPolicy).not.toHaveBeenCalled();

    rerender({ ...initial, contentId: 2, dbDirection: 'rtl' });
    expect(onApply).toHaveBeenLastCalledWith('rtl');
    expect(result.current.suggestion).toBeNull();

    // 作品の値が無い作品ではユーザー設定に落ちる
    rerender({ ...initial, contentId: 3, dbDirection: null });
    expect(onApply).toHaveBeenLastCalledWith('ltr');
  });

  it('acceptAlways はポリシーを保存させたうえで適用する', () => {
    const { result, onApply, persistPolicy } = setup({ dbDirection: 'rtl' });
    act(() => result.current.acceptAlways());
    expect(persistPolicy).toHaveBeenCalledExactlyOnceWith('content');
    expect(onApply).toHaveBeenLastCalledWith('rtl');
    expect(result.current.suggestion).toBeNull();
  });

  it('dismiss は適用せずに提案を消す', () => {
    const { result, onApply } = setup({ dbDirection: 'rtl' });
    act(() => result.current.dismiss());
    expect(onApply).toHaveBeenCalledTimes(1);
    expect(result.current.suggestion).toBeNull();
  });
});
