import { describe, expect, it, vi, beforeEach } from 'vitest';
import { fetchCollectedThumbnailFile } from './fetchCollectedThumbnailFile';

function stubFetch(blob: Blob | null) {
  globalThis.fetch = vi.fn(async () => {
    if (!blob) throw new Error('network');
    return { ok: true, blob: async () => blob };
  }) as unknown as typeof fetch;
}

beforeEach(() => vi.restoreAllMocks());

describe('fetchCollectedThumbnailFile', () => {
  it('配信口の画像を Content-Type に応じた名前の File にする', async () => {
    stubFetch(new Blob(['x'], { type: 'image/webp' }));
    const file = await fetchCollectedThumbnailFile('/api/inbox/collected/12/thumbnail');
    expect(file?.name).toBe('thumbnail.webp');
    expect(file?.type).toBe('image/webp');
    expect(globalThis.fetch).toHaveBeenCalledWith('/api/inbox/collected/12/thumbnail');
  });

  it('知らない Content-Type でも名前は付ける（サーバは 4 形式に固定しているので通常は来ない）', async () => {
    stubFetch(new Blob(['x'], { type: 'application/octet-stream' }));
    expect((await fetchCollectedThumbnailFile('/t'))?.name).toBe('thumbnail.img');
  });

  it('取れなかった / 空のときは null（取り込みは止めず、呼び出し側が文言を出す）', async () => {
    stubFetch(null);
    expect(await fetchCollectedThumbnailFile('/t')).toBeNull();
    stubFetch(new Blob([], { type: 'image/png' }));
    expect(await fetchCollectedThumbnailFile('/t')).toBeNull();
  });
});
