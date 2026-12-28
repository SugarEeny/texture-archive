import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { isAudioTrackGone, resetAudioAvailabilityForTest } from './audioTrackAvailability';
import type { AudioQueueItem } from '../utils/audioQueue';

function item(contentId: number, fileIndex = 0): AudioQueueItem {
  return {
    contentId,
    fileIndex,
    kind: 'audio',
    fileName: `${fileIndex}.mp3`,
    durationMs: 60000,
    contentTitle: `作品${contentId}`,
    thumbnailUrl: null
  };
}

describe('isAudioTrackGone', () => {
  beforeEach(() => {
    resetAudioAvailabilityForTest();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('404 なら削除済みと判定する', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(null, { status: 404 })));
    await expect(isAudioTrackGone(item(1))).resolves.toBe(true);
  });

  it('配信できる（206）なら削除済みではない', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(null, { status: 206 })));
    await expect(isAudioTrackGone(item(1))).resolves.toBe(false);
  });

  it('通信断（reject）は削除扱いしない（キューを守る）', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')));
    await expect(isAudioTrackGone(item(1))).resolves.toBe(false);
  });

  it('500 等の一時的エラーも削除扱いしない', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(null, { status: 500 })));
    await expect(isAudioTrackGone(item(1))).resolves.toBe(false);
  });

  it('本体を読ませないため Range 付き HEAD で問い合わせる', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 404 }));
    vi.stubGlobal('fetch', fetchMock);
    await isAudioTrackGone(item(5, 2));
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('/api/contents/5/audio/file?fileIndex=2');
    expect(init.method).toBe('HEAD');
    expect(init.headers).toMatchObject({ Range: 'bytes=0-0' });
  });

  it('同一作品の確認が飛行中なら重複リクエストしない', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 404 }));
    vi.stubGlobal('fetch', fetchMock);
    const [first, second] = await Promise.all([
      isAudioTrackGone(item(1, 0)),
      isAudioTrackGone(item(1, 1))
    ]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(first).toBe(true);
    // 確認中の重複呼び出しは「まだ判定できない」= false を返す
    expect(second).toBe(false);
  });

  it('確認完了後は同じ作品を再確認できる', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 404 }));
    vi.stubGlobal('fetch', fetchMock);
    await isAudioTrackGone(item(1));
    await isAudioTrackGone(item(1));
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});

/**
 * 型は通るのに実在作品が消える事故の回帰。動画項目に対して音声エンドポイントを
 * HEAD すると、動画作品には音声ファイルが無いので必ず 404 になり、呼び出し元の
 * dropContents がその作品のトラックをキューから丸ごと消す。
 */
describe('動画項目は問い合わせない', () => {
  it('fetch を一切呼ばず false を返す', async () => {
    const spy = vi.spyOn(globalThis, 'fetch');
    const videoItem = { ...item(42, 0), kind: 'video' as const };

    await expect(isAudioTrackGone(videoItem)).resolves.toBe(false);
    expect(spy).not.toHaveBeenCalled();
  });
});
