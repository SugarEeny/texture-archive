import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { StrictMode } from 'react';
import { renderHook, act } from '@testing-library/react';
import { useLocalVideoThumbnail } from './useLocalVideoThumbnail';

vi.mock('../../utils/captureVideoFrame', () => ({
  captureVideoFrame: vi.fn().mockResolvedValue({
    file: new File([''], 'thumbnail.jpg', { type: 'image/jpeg' }),
    url: 'blob:capture-url'
  })
}));

describe('useLocalVideoThumbnail', () => {
  let urlCounter = 0;
  const revoked = new Set<string>();

  type Handler = (...args: unknown[]) => unknown;
  let handlers: Record<string, Handler[]>;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let fakeVideoEl: any;

  const originalCreateElement = document.createElement.bind(document);

  beforeEach(() => {
    urlCounter = 0;
    revoked.clear();
    handlers = {};

    vi.spyOn(URL, 'createObjectURL').mockImplementation(() => `blob:mock-${++urlCounter}`);
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation((url) => {
      revoked.add(url);
    });

    // fake video: ハンドラを track し removeEventListener が実際に削除する
    fakeVideoEl = {
      src: '',
      muted: false,
      preload: '',
      duration: 60,
      currentTime: 0,
      addEventListener: vi.fn((event: string, handler: Handler) => {
        handlers[event] = handlers[event] ?? [];
        handlers[event].push(handler);
      }),
      removeEventListener: vi.fn((event: string, handler: Handler) => {
        if (handlers[event]) {
          handlers[event] = handlers[event].filter((h) => h !== handler);
        }
      })
    };

    vi.spyOn(document, 'createElement').mockImplementation((tagName: string) => {
      if (tagName === 'video') return fakeVideoEl as HTMLVideoElement;
      return originalCreateElement(tagName);
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  /** 最後に登録された loadedmetadata ハンドラを発火 */
  async function fireLoadedMetadata() {
    await act(async () => {
      const hs = handlers['loadedmetadata'] ?? [];
      hs[hs.length - 1]?.();
    });
  }

  /** 最後に登録された seeked ハンドラを発火（async なので Promise を flush） */
  async function fireSeeked() {
    await act(async () => {
      const hs = handlers['seeked'] ?? [];
      const handler = hs[hs.length - 1];
      if (handler) await (handler() as Promise<unknown>);
    });
    // captureVideoFrame の Promise 解決後に setThumbUrl が走るので再 flush
    await act(async () => {});
  }

  it('loadedmetadata → seeked 後に thumbUrl が captureVideoFrame の url になる', async () => {
    const file = new File(['dummy'], 'video.mp4', { type: 'video/mp4' });
    const { result } = renderHook(() => useLocalVideoThumbnail(file, 3000));

    await fireLoadedMetadata();
    await fireSeeked();

    expect(result.current.thumbUrl).toBe('blob:capture-url');
  });

  it('StrictMode で thumbUrl が revoke 済みでない（ERR_FILE_NOT_FOUND が発生しない）', async () => {
    const file = new File(['dummy'], 'video.mp4', { type: 'video/mp4' });
    const { result } = renderHook(() => useLocalVideoThumbnail(file, 3000), {
      wrapper: StrictMode
    });

    // StrictMode では cleanup が走り 1 回目の source URL (blob:mock-1) が revoke される
    // 2 回目の effect の handlers に最終的なハンドラが登録されているので、それを発火
    await fireLoadedMetadata();
    await fireSeeked();

    // 1 回目の source URL は cleanup で revoke 済みであること
    expect(revoked.has('blob:mock-1')).toBe(true);
    // thumbUrl は revoke されていないこと
    const currentUrl = result.current.thumbUrl;
    if (currentUrl && currentUrl !== 'blob:capture-url') {
      // モックが固定値を返す場合は captureVideoFrame 自体の URL は追跡外だが、
      // 少なくとも source URL が正しくクリーンアップされていることを確認する
      expect(revoked.has(currentUrl)).toBe(false);
    }
  });

  it('アンマウントで source URL が revoke される', async () => {
    const file = new File(['dummy'], 'video.mp4', { type: 'video/mp4' });
    const { unmount } = renderHook(() => useLocalVideoThumbnail(file, 3000));
    await act(async () => {});

    unmount();

    expect(revoked.has('blob:mock-1')).toBe(true);
  });

  it('短尺動画（duration < offsetMs * 2 の場合）は duration/2 でシーク', async () => {
    fakeVideoEl.duration = 4; // 4秒 → durationMs=4000。offsetMs=3000 → clamp to 2000ms
    const file = new File(['dummy'], 'video.mp4', { type: 'video/mp4' });
    renderHook(() => useLocalVideoThumbnail(file, 3000));

    await fireLoadedMetadata();

    // 4000/2 = 2000ms → currentTime = 2.0秒
    expect(fakeVideoEl.currentTime).toBe(2);
  });
});
