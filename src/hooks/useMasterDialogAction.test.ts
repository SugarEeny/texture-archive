import { describe, it, expect, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { useMasterDialogAction } from './useMasterDialogAction';
import { ApiError } from '@/services/apiFetch';

/** 手動で解決・拒否できる Promise。実行中（pending）の状態を作るため */
function deferred<T>() {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe('useMasterDialogAction', () => {
  it('初期状態はエラーなし', () => {
    const { result } = renderHook(() => useMasterDialogAction());
    expect(result.current.error).toBeNull();
  });

  it('成功したら true を返し、エラーは出ない', async () => {
    const { result } = renderHook(() => useMasterDialogAction());
    const fn = vi.fn().mockResolvedValue(undefined);
    let ok: boolean | undefined;
    await act(async () => {
      ok = await result.current.run(fn);
    });
    expect(ok).toBe(true);
    expect(fn).toHaveBeenCalledOnce();
    expect(result.current.error).toBeNull();
  });

  it('Error で失敗したら false を返し、その message をエラーにする', async () => {
    const { result } = renderHook(() => useMasterDialogAction());
    let ok: boolean | undefined;
    await act(async () => {
      ok = await result.current.run(() => Promise.reject(new Error('使用中のため削除できません')));
    });
    expect(ok).toBe(false);
    expect(result.current.error).toBe('使用中のため削除できません');
  });

  it('ApiError（Error のサブクラス）も message を出す', async () => {
    const { result } = renderHook(() => useMasterDialogAction());
    await act(async () => {
      await result.current.run(() => Promise.reject(new ApiError(409, '最後の管理者は外せません')));
    });
    expect(result.current.error).toBe('最後の管理者は外せません');
  });

  it('Error 以外が投げられたら既定の文言にする', async () => {
    const { result } = renderHook(() => useMasterDialogAction());
    await act(async () => {
      await result.current.run(() => Promise.reject('文字列の reject'));
    });
    expect(result.current.error).toBe('操作に失敗しました');
  });

  it('fallback を渡すと Error 以外のときその文言になる', async () => {
    const { result } = renderHook(() => useMasterDialogAction());
    await act(async () => {
      await result.current.run(() => Promise.reject(null), { fallback: '削除に失敗しました' });
    });
    expect(result.current.error).toBe('削除に失敗しました');
  });

  // role=alert に空文字が出ると「何か失敗した」ことすら伝わらない
  it('message が空の Error は fallback にする', async () => {
    const { result } = renderHook(() => useMasterDialogAction());
    await act(async () => {
      await result.current.run(() => Promise.reject(new Error('')), {
        fallback: '廃止に失敗しました'
      });
    });
    expect(result.current.error).toBe('廃止に失敗しました');
  });

  it('同期的に throw する関数でも例外を漏らさず失敗として扱う', async () => {
    const { result } = renderHook(() => useMasterDialogAction());
    let ok: boolean | undefined;
    await act(async () => {
      ok = await result.current.run(() => {
        throw new Error('同期の失敗');
      });
    });
    expect(ok).toBe(false);
    expect(result.current.error).toBe('同期の失敗');
  });

  describe('toMessage（エラーから文言を作る関数）', () => {
    it('渡すと Error の message や fallback より優先され、元のエラーを受け取る', async () => {
      const { result } = renderHook(() => useMasterDialogAction());
      const toMessage = vi.fn((err: unknown) => {
        const detail = (err instanceof ApiError ? err.detail : undefined) as
          | { usageCount?: number }
          | undefined;
        return `${detail?.usageCount ?? 0} 件の作品で使われているため削除できません`;
      });
      const err = new ApiError(409, 'conflict', { usageCount: 4 });
      await act(async () => {
        await result.current.run(() => Promise.reject(err), {
          fallback: '使われない文言',
          toMessage
        });
      });
      expect(toMessage).toHaveBeenCalledWith(err);
      expect(result.current.error).toBe('4 件の作品で使われているため削除できません');
    });

    it('成功したときは呼ばれない', async () => {
      const { result } = renderHook(() => useMasterDialogAction());
      const toMessage = vi.fn(() => 'x');
      await act(async () => {
        await result.current.run(() => Promise.resolve(), { toMessage });
      });
      expect(toMessage).not.toHaveBeenCalled();
      expect(result.current.error).toBeNull();
    });
  });

  describe('再実行・クリア', () => {
    it('再実行を始めた時点で前のエラーが消える（実行中は古い失敗を見せない）', async () => {
      const { result } = renderHook(() => useMasterDialogAction());
      await act(async () => {
        await result.current.run(() => Promise.reject(new Error('1 回目の失敗')));
      });
      expect(result.current.error).toBe('1 回目の失敗');

      const pending = deferred<void>();
      let second: Promise<boolean> | undefined;
      act(() => {
        second = result.current.run(() => pending.promise);
      });
      expect(result.current.error).toBeNull();

      await act(async () => {
        pending.resolve();
        await second;
      });
      expect(result.current.error).toBeNull();
    });

    it('再実行でまた失敗したら新しい文言に置き換わる', async () => {
      const { result } = renderHook(() => useMasterDialogAction());
      await act(async () => {
        await result.current.run(() => Promise.reject(new Error('1 回目の失敗')));
      });
      await act(async () => {
        await result.current.run(() => Promise.reject(new Error('2 回目の失敗')));
      });
      expect(result.current.error).toBe('2 回目の失敗');
    });

    it('clearError でエラーを消せる（ダイアログを開き直したとき用）', async () => {
      const { result } = renderHook(() => useMasterDialogAction());
      await act(async () => {
        await result.current.run(() => Promise.reject(new Error('失敗')));
      });
      expect(result.current.error).toBe('失敗');
      act(() => result.current.clearError());
      expect(result.current.error).toBeNull();
    });

    // actions オブジェクトを memo したとき、run / clearError の参照が変わると毎回作り直しになる
    it('run / clearError の参照は再レンダーしても変わらない', async () => {
      const { result, rerender } = renderHook(() => useMasterDialogAction());
      const { run, clearError } = result.current;
      await act(async () => {
        await result.current.run(() => Promise.reject(new Error('失敗')));
      });
      rerender();
      expect(result.current.run).toBe(run);
      expect(result.current.clearError).toBe(clearError);
    });
  });
});
