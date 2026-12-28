import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';

vi.mock('../services/api', () => ({ api: { preflightDownload: vi.fn() } }));
vi.mock('../services/apiFetch', () => ({ apiFetch: vi.fn() }));
vi.mock('../utils/triggerUrlDownload', () => ({ triggerUrlDownload: vi.fn() }));

import { api } from '../services/api';
import { apiFetch } from '../services/apiFetch';
import { triggerUrlDownload } from '../utils/triggerUrlDownload';
import { DOWNLOAD_TOO_LARGE_MESSAGE, SHARE_UNAVAILABLE_MESSAGE } from '../utils/iosShareDownload';
import { useContentDownload } from './useContentDownload';

const mockPreflight = vi.mocked(api.preflightDownload);
const mockApiFetch = vi.mocked(apiFetch);
const mockTrigger = vi.mocked(triggerUrlDownload);

/** ストリーミング応答の double。chunks を順に読み出し、最後は done: true を返す */
function makeStreamResponse(chunks: Uint8Array[], headers: Record<string, string> = {}): Response {
  let i = 0;
  const reader = {
    read: vi.fn(async () => {
      if (i < chunks.length) {
        const value = chunks[i];
        i += 1;
        return { done: false, value };
      }
      return { done: true, value: undefined };
    }),
    cancel: vi.fn(async () => {})
  };
  return {
    ok: true,
    status: 200,
    headers: new Headers(headers),
    body: { getReader: () => reader }
  } as unknown as Response;
}

beforeEach(() => {
  mockPreflight.mockReset();
  mockApiFetch.mockReset();
  mockTrigger.mockReset();
});

describe('useContentDownload', () => {
  it('事前チェックが通ったらダウンロードを開始する', async () => {
    mockPreflight.mockResolvedValue({ size: 100 });
    const { result } = renderHook(() => useContentDownload());

    let started = false;
    await act(async () => {
      started = await result.current.start('/api/contents/1/download');
    });

    expect(mockPreflight).toHaveBeenCalledWith('/api/contents/1/download');
    expect(mockTrigger).toHaveBeenCalledWith('/api/contents/1/download');
    expect(started).toBe(true);
    expect(result.current.error).toBeNull();
  });

  it('事前チェックが失敗したらダウンロードを開始せずエラーを出す', async () => {
    mockPreflight.mockRejectedValue(new Error('ダウンロードできるファイルが見つかりません'));
    const { result } = renderHook(() => useContentDownload());

    let started = true;
    await act(async () => {
      started = await result.current.start('/api/contents/1/download');
    });

    expect(mockTrigger).not.toHaveBeenCalled();
    expect(started).toBe(false);
    expect(result.current.error).toBe('ダウンロードできるファイルが見つかりません');
  });

  it('失敗しても isPreparing は必ず戻る', async () => {
    // 戻し忘れるとボタンが永久に disabled になる
    mockPreflight.mockRejectedValue(new Error('失敗'));
    const { result } = renderHook(() => useContentDownload());

    await act(async () => {
      await result.current.start('/api/contents/1/download');
    });

    expect(result.current.isPreparing).toBe(false);
  });

  it('再実行時に前回のエラーを消す', async () => {
    mockPreflight.mockRejectedValueOnce(new Error('失敗'));
    mockPreflight.mockResolvedValueOnce({ size: 1 });
    const { result } = renderHook(() => useContentDownload());

    await act(async () => {
      await result.current.start('/api/contents/1/download');
    });
    expect(result.current.error).toBe('失敗');

    await act(async () => {
      await result.current.start('/api/contents/1/download');
    });

    expect(result.current.error).toBeNull();
  });

  it('iOS のホーム画面アプリでなければ apiFetch（本体取得）を呼ばない', async () => {
    mockPreflight.mockResolvedValue({ size: 1 });
    const { result } = renderHook(() => useContentDownload());

    await act(async () => {
      await result.current.start('/api/contents/1/download');
    });

    expect(mockApiFetch).not.toHaveBeenCalled();
  });

  // iOS のホーム画面アプリ（standalone）では、直リンクも window.open による別ビューも
  // うまくいかない（実機で確認）。navigator.share({ files }) の共有シート経由で保存する
  describe('iOS のホーム画面アプリ', () => {
    let mockShare: ReturnType<typeof vi.fn>;
    let mockCanShare: ReturnType<typeof vi.fn>;

    beforeEach(() => {
      mockShare = vi.fn().mockResolvedValue(undefined);
      mockCanShare = vi.fn().mockReturnValue(true);
      vi.stubGlobal('navigator', {
        ...navigator,
        standalone: true,
        share: mockShare,
        canShare: mockCanShare
      });
    });
    afterEach(() => {
      vi.unstubAllGlobals();
    });

    it('本体を取得して共有シートで保存する', async () => {
      mockPreflight.mockResolvedValue({ size: 100 });
      mockApiFetch.mockResolvedValue(
        makeStreamResponse([new Uint8Array([1, 2, 3])], {
          'Content-Disposition': 'attachment; filename="a.cbz"',
          'Content-Type': 'application/vnd.comicbook+zip'
        })
      );
      const { result } = renderHook(() => useContentDownload());

      let started = false;
      await act(async () => {
        started = await result.current.start('/api/contents/1/download');
      });

      expect(mockApiFetch).toHaveBeenCalledWith('/api/contents/1/download');
      expect(mockShare).toHaveBeenCalledTimes(1);
      const sharedFile = mockShare.mock.calls[0][0].files[0] as File;
      expect(sharedFile.name).toBe('a.cbz');
      expect(sharedFile.type).toBe('application/vnd.comicbook+zip');
      expect(mockTrigger).not.toHaveBeenCalled();
      expect(started).toBe(true);
      expect(result.current.pendingShare).toBe(false);
    });

    // HTTP（LAN の IP 直打ちなど）は安全な接続でないため navigator.share 自体が無い（実機で確認）。
    // 取得しても渡せないので取得せず、リンクをコピーして Safari で開いてもらう
    it('共有シートが使えない（share が無い）なら取得せず、案内とコピー用のリンクを出す', async () => {
      vi.stubGlobal('navigator', { ...navigator, standalone: true, share: undefined });
      const { result } = renderHook(() => useContentDownload());

      let started = true;
      await act(async () => {
        started = await result.current.start('/api/contents/1/download');
      });

      expect(started).toBe(false);
      expect(mockPreflight).not.toHaveBeenCalled();
      expect(mockApiFetch).not.toHaveBeenCalled();
      expect(result.current.error).toBe(SHARE_UNAVAILABLE_MESSAGE);
      expect(result.current.copyUrl).toBe(`${window.location.origin}/api/contents/1/download`);
    });

    it('copyLink() でリンクをコピーし、copyResult が copied になる', async () => {
      vi.stubGlobal('navigator', { ...navigator, standalone: true, share: undefined });
      const execCommand = vi.fn().mockReturnValue(true);
      document.execCommand = execCommand;
      const { result } = renderHook(() => useContentDownload());
      await act(async () => {
        await result.current.start('/api/contents/1/download');
      });

      act(() => {
        result.current.copyLink();
      });

      expect(execCommand).toHaveBeenCalledWith('copy');
      expect(result.current.copyResult).toBe('copied');
    });

    // コピーできなかったら、URL を手で写してもらう欄を出すために failed を返す
    it('コピーに失敗したら copyResult が failed になる', async () => {
      vi.stubGlobal('navigator', { ...navigator, standalone: true, share: undefined });
      document.execCommand = vi.fn().mockReturnValue(false);
      const { result } = renderHook(() => useContentDownload());
      await act(async () => {
        await result.current.start('/api/contents/1/download');
      });

      act(() => {
        result.current.copyLink();
      });

      expect(result.current.copyResult).toBe('failed');
    });

    it('上限を超えたときもコピー用のリンクを出す（Safari で落とせるため）', async () => {
      mockPreflight.mockResolvedValue({ size: 600 * 1024 * 1024 });
      const { result } = renderHook(() => useContentDownload());

      await act(async () => {
        await result.current.start('/api/contents/1/download');
      });

      expect(result.current.copyUrl).toBe(`${window.location.origin}/api/contents/1/download`);
    });

    it('事前確認の size が上限を超えていれば取得せずエラーにする', async () => {
      mockPreflight.mockResolvedValue({ size: 600 * 1024 * 1024 });
      const { result } = renderHook(() => useContentDownload());

      let started = true;
      await act(async () => {
        started = await result.current.start('/api/contents/1/download');
      });

      expect(mockApiFetch).not.toHaveBeenCalled();
      expect(started).toBe(false);
      expect(result.current.error).toBe(DOWNLOAD_TOO_LARGE_MESSAGE);
    });

    it('size 不明のまま読みながら上限を超えたら取得を中断してエラーにする', async () => {
      mockPreflight.mockResolvedValue({ size: null });
      const big = new Uint8Array(300 * 1024 * 1024);
      mockApiFetch.mockResolvedValue(makeStreamResponse([big, big]));
      const { result } = renderHook(() => useContentDownload());

      let started = true;
      await act(async () => {
        started = await result.current.start('/api/contents/1/download');
      });

      expect(started).toBe(false);
      expect(result.current.error).toBe(DOWNLOAD_TOO_LARGE_MESSAGE);
      expect(mockShare).not.toHaveBeenCalled();
    });

    it('NotAllowedError（transient activation 切れ）なら pendingShare になり、share() で呼び直せる', async () => {
      mockPreflight.mockResolvedValue({ size: 1 });
      mockApiFetch.mockResolvedValue(makeStreamResponse([new Uint8Array([1])]));
      mockShare.mockRejectedValueOnce(
        Object.assign(new Error('not allowed'), { name: 'NotAllowedError' })
      );
      const { result } = renderHook(() => useContentDownload());

      let started = true;
      await act(async () => {
        started = await result.current.start('/api/contents/1/download');
      });

      expect(started).toBe(false);
      expect(result.current.pendingShare).toBe(true);
      expect(result.current.error).toBeNull();

      mockShare.mockResolvedValueOnce(undefined);
      await act(async () => {
        result.current.share();
      });

      expect(mockShare).toHaveBeenCalledTimes(2);
      expect(result.current.pendingShare).toBe(false);
    });

    it('AbortError（ユーザーがシートを閉じた）ならエラーにしない', async () => {
      mockPreflight.mockResolvedValue({ size: 1 });
      mockApiFetch.mockResolvedValue(makeStreamResponse([new Uint8Array([1])]));
      mockShare.mockRejectedValueOnce(Object.assign(new Error('aborted'), { name: 'AbortError' }));
      const { result } = renderHook(() => useContentDownload());

      let started = false;
      await act(async () => {
        started = await result.current.start('/api/contents/1/download');
      });

      expect(started).toBe(true);
      expect(result.current.error).toBeNull();
      expect(result.current.pendingShare).toBe(false);
    });

    it('canShare が false なら共有できない旨のエラーを出す', async () => {
      mockPreflight.mockResolvedValue({ size: 1 });
      mockApiFetch.mockResolvedValue(makeStreamResponse([new Uint8Array([1])]));
      mockCanShare.mockReturnValue(false);
      const { result } = renderHook(() => useContentDownload());

      let started = true;
      await act(async () => {
        started = await result.current.start('/api/contents/1/download');
      });

      expect(started).toBe(false);
      expect(mockShare).not.toHaveBeenCalled();
      expect(result.current.error).toBe(
        'この端末ではアプリから保存できません。Safari で開いてダウンロードしてください'
      );
    });
  });
});
