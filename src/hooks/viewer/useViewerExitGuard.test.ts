// @vitest-environment jsdom
/**
 * useViewerExitGuard のテスト。
 * close() の idx フォールバック分岐 / ブラウザ戻る介入 / モーダルゲート / idle（idx>0 時）/
 * StrictMode 再現（リグレッション防止）を検証。
 */
import { StrictMode, useState } from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';
import { useBrowserBackDismiss } from '../useBrowserBackDismiss';
import { useViewerExitGuard } from './useViewerExitGuard';

const mockNavigate = vi.fn();

vi.mock('react-router-dom', () => ({
  useNavigate: () => mockNavigate
}));

beforeEach(() => {
  mockNavigate.mockClear();
  // デフォルトを idx:0（直リンク）に設定
  history.replaceState({ idx: 0 }, '');
});

afterEach(() => {
  // テスト間で history スタックが汚染しないようリセット
  history.replaceState({ idx: 0 }, '');
});

describe('close() — idx フォールバック分岐', () => {
  it('idx が 0 のとき詳細ページへ navigate する', () => {
    history.replaceState({ idx: 0 }, '');
    const { result } = renderHook(() => useViewerExitGuard(5, false));
    act(() => result.current());
    expect(mockNavigate).toHaveBeenCalledWith('/contents/5');
    expect(mockNavigate).not.toHaveBeenCalledWith(-1);
  });

  it('idx が 1 以上のとき navigate(-1) する', () => {
    history.replaceState({ idx: 1 }, '');
    const { result } = renderHook(() => useViewerExitGuard(5, false));
    act(() => result.current());
    expect(mockNavigate).toHaveBeenCalledWith(-1);
  });

  it('history.state が null のとき（ブラウザ環境で稀）詳細ページへフォールバック', () => {
    history.replaceState(null, '');
    const { result } = renderHook(() => useViewerExitGuard(7, false));
    act(() => result.current());
    expect(mockNavigate).toHaveBeenCalledWith('/contents/7');
  });
});

describe('ブラウザ戻る介入（idx=0 のとき）', () => {
  it('マウント時に __viewerExitGuard 番兵を pushState する', () => {
    history.replaceState({ idx: 0 }, '');
    renderHook(() => useViewerExitGuard(5, false));
    expect((history.state as Record<string, unknown>).__viewerExitGuard).toBe(true);
  });

  it('popstate 発火時に詳細ページへ navigate する（replace:true）', async () => {
    history.replaceState({ idx: 0 }, '');
    renderHook(() => useViewerExitGuard(5, false));
    await act(async () => {
      // ユーザーの戻るは番兵より前のエントリへ着地するため番兵フラグが消える。
      // jsdom の dispatchEvent は履歴を動かさないので着地先を明示的に模倣する
      history.replaceState({ idx: 0 }, '');
      window.dispatchEvent(new PopStateEvent('popstate'));
    });
    expect(mockNavigate).toHaveBeenCalledWith('/contents/5', { replace: true });
  });

  it('アンマウント時に history.go を呼ばない（自己 popstate を発生させない）', () => {
    history.replaceState({ idx: 0 }, '');
    const goSpy = vi.spyOn(history, 'go');
    const { unmount } = renderHook(() => useViewerExitGuard(5, false));
    unmount();
    expect(goSpy).not.toHaveBeenCalled();
    goSpy.mockRestore();
  });

  it('番兵が既に立っているとき pushState しない（冪等性）', () => {
    history.replaceState({ idx: 0, __viewerExitGuard: true }, '');
    const pushSpy = vi.spyOn(history, 'pushState');
    renderHook(() => useViewerExitGuard(5, false));
    expect(pushSpy).not.toHaveBeenCalled();
    pushSpy.mockRestore();
  });

  it('StrictMode 再現: 二重マウントで起動直後に navigate しない', async () => {
    // StrictMode では mount→cleanup→mount が同期実行される
    // cleanup で go(-1) を呼ぶと自己 popstate が発火し再マウント後のハンドラに誤捕捉される
    history.replaceState({ idx: 0 }, '');
    renderHook(() => useViewerExitGuard(5, false), { wrapper: StrictMode });
    // popstate を手動発火しない状態では navigate が呼ばれていない
    expect(mockNavigate).not.toHaveBeenCalledWith('/contents/5', { replace: true });
  });
});

describe('モーダルゲート', () => {
  it('isModalOpen=true のとき popstate が来ても navigate しない', async () => {
    history.replaceState({ idx: 0 }, '');
    renderHook(() => useViewerExitGuard(5, true));
    await act(async () => {
      window.dispatchEvent(new PopStateEvent('popstate'));
    });
    expect(mockNavigate).not.toHaveBeenCalled();
  });
});

describe('idle（idx>0 の通常遷移）', () => {
  it('idx>0 のとき番兵を pushState しない', () => {
    history.replaceState({ idx: 1 }, '');
    const pushSpy = vi.spyOn(history, 'pushState');
    renderHook(() => useViewerExitGuard(5, false));
    expect(pushSpy).not.toHaveBeenCalled();
    pushSpy.mockRestore();
  });
});

describe('モーダルを閉じた巻き戻しと区別する（回帰防止）', () => {
  // useBrowserBackDismiss が cleanup で history.go(-1) すると番兵エントリへ戻る。
  // これを「ユーザーの戻る」と誤認するとモーダルを閉じただけでビューアーごと離脱してしまう。
  it('番兵エントリが current のままの popstate では離脱しない', async () => {
    history.replaceState({ idx: 0 }, '');
    renderHook(() => useViewerExitGuard(5, false));
    // フックが番兵を push 済み。モーダルの go(-1) はこの番兵エントリへ着地する
    expect((history.state as Record<string, unknown>).__viewerExitGuard).toBe(true);

    await act(async () => {
      window.dispatchEvent(new PopStateEvent('popstate'));
    });

    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it('番兵エントリが current のままの popstate では onLeave も呼ばれない', async () => {
    history.replaceState({ idx: 0 }, '');
    const onLeave = vi.fn();
    renderHook(() => useViewerExitGuard(5, false, onLeave));

    await act(async () => {
      window.dispatchEvent(new PopStateEvent('popstate'));
    });

    expect(onLeave).not.toHaveBeenCalled();
  });
});

describe('useBrowserBackDismiss 連携（実フック・実履歴）', () => {
  // 旧実装はガード印の state を模倣して検証していた。今は modalHistoryStack が積んだ本物のエントリで、
  // 番兵の印（__viewerExitGuard）と idx が引き継がれ、モーダルの巻き戻しがビューアー離脱に
  // 化けないことを確かめる
  const settle = () => act(() => new Promise((resolve) => setTimeout(resolve, 20)));

  function useHarness() {
    const [open, setOpen] = useState(false);
    useBrowserBackDismiss(open, () => setOpen(false));
    const close = useViewerExitGuard(5, open);
    return { open, setOpen, close };
  }

  beforeEach(() => {
    // 前のテストが残した印付きエントリの上で、直リンク（idx=0）として始める
    history.pushState({ idx: 0 }, '');
  });

  it('モーダルエントリが current かつ idx が保持されているとき close() は navigate(-1) する', () => {
    history.replaceState({ idx: 1 }, '');
    const { result } = renderHook(useHarness);
    act(() => result.current.setOpen(true));
    expect(history.state).toEqual(expect.objectContaining({ idx: 1, __modalDepth: 1 }));

    act(() => result.current.close());

    expect(mockNavigate).toHaveBeenCalledWith(-1);
    expect(mockNavigate).not.toHaveBeenCalledWith('/contents/5');
  });

  it('直リンクでモーダルを開き、× で閉じても離脱しない', async () => {
    const { result } = renderHook(useHarness);
    act(() => result.current.setOpen(true));
    // 番兵の印をスタックのエントリが引き継ぐ
    expect(history.state).toEqual(
      expect.objectContaining({ __viewerExitGuard: true, __modalDepth: 1 })
    );

    act(() => result.current.setOpen(false));
    await settle();

    expect(mockNavigate).not.toHaveBeenCalled();
    expect((history.state as Record<string, unknown>).__viewerExitGuard).toBe(true);
    expect((history.state as Record<string, unknown>).__modalDepth).toBeUndefined();
  });

  it('戻る 1 回ではモーダルだけ閉じ、2 回目で従来どおり詳細ページへ離脱する', async () => {
    const { result } = renderHook(useHarness);
    act(() => result.current.setOpen(true));

    act(() => history.back());
    await waitFor(() => expect(result.current.open).toBe(false));
    await settle();
    expect(mockNavigate).not.toHaveBeenCalled();

    act(() => history.back());
    await waitFor(() =>
      expect(mockNavigate).toHaveBeenCalledWith('/contents/5', { replace: true })
    );
  });
});

describe('onLeave（第3引数）', () => {
  it('未指定時は挙動が変わらない（画像ビューアー等の既存呼び出し互換）', () => {
    history.replaceState({ idx: 0 }, '');
    const { result } = renderHook(() => useViewerExitGuard(5, false));
    expect(() => act(() => result.current())).not.toThrow();
    expect(mockNavigate).toHaveBeenCalledWith('/contents/5');
  });

  it('close() 呼び出し時に onLeave が navigate より前に呼ばれる', () => {
    history.replaceState({ idx: 0 }, '');
    const calls: string[] = [];
    const onLeave = vi.fn(() => calls.push('leave'));
    mockNavigate.mockImplementation(() => calls.push('navigate'));
    const { result } = renderHook(() => useViewerExitGuard(5, false, onLeave));
    act(() => result.current());
    expect(onLeave).toHaveBeenCalledTimes(1);
    expect(calls).toEqual(['leave', 'navigate']);
  });

  it('popstate（戻るボタン）でも onLeave が呼ばれる', async () => {
    history.replaceState({ idx: 0 }, '');
    const onLeave = vi.fn();
    renderHook(() => useViewerExitGuard(5, false, onLeave));
    await act(async () => {
      // 着地先は番兵より前（フラグなし）。上の navigate テストと同じ理由で明示する
      history.replaceState({ idx: 0 }, '');
      window.dispatchEvent(new PopStateEvent('popstate'));
    });
    expect(onLeave).toHaveBeenCalledTimes(1);
  });

  it('isModalOpen=true のときは popstate が来ても onLeave は呼ばれない', async () => {
    history.replaceState({ idx: 0 }, '');
    const onLeave = vi.fn();
    renderHook(() => useViewerExitGuard(5, true, onLeave));
    await act(async () => {
      window.dispatchEvent(new PopStateEvent('popstate'));
    });
    expect(onLeave).not.toHaveBeenCalled();
  });

  it('onLeave の参照が変わっても close() の参照は安定している', () => {
    history.replaceState({ idx: 0 }, '');
    const { result, rerender } = renderHook(
      ({ onLeave }) => useViewerExitGuard(5, false, onLeave),
      { initialProps: { onLeave: vi.fn() } }
    );
    const firstClose = result.current;
    rerender({ onLeave: vi.fn() });
    expect(result.current).toBe(firstClose);
  });

  it('rerender 後も最新の onLeave が呼ばれる（ref 経由の参照）', () => {
    history.replaceState({ idx: 0 }, '');
    const onLeaveA = vi.fn();
    const onLeaveB = vi.fn();
    const { result, rerender } = renderHook(
      ({ onLeave }) => useViewerExitGuard(5, false, onLeave),
      { initialProps: { onLeave: onLeaveA } }
    );
    rerender({ onLeave: onLeaveB });
    act(() => result.current());
    expect(onLeaveA).not.toHaveBeenCalled();
    expect(onLeaveB).toHaveBeenCalledTimes(1);
  });
});
