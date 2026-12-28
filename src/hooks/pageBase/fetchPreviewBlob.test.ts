import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fetchPreviewBlob } from './fetchPreviewBlob';

describe('fetchPreviewBlob', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('空文字の場合は null を返す', async () => {
    const result = await fetchPreviewBlob('');
    expect(result).toBeNull();
  });

  it('fetch 成功時は Blob を返す', async () => {
    const mockBlob = new Blob(['data'], { type: 'image/jpeg' });
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({ ok: true, blob: () => Promise.resolve(mockBlob) })
    );
    const result = await fetchPreviewBlob('blob:http://localhost/abc');
    expect(result).toBe(mockBlob);
  });

  it('応答が ok でない（404 の JSON 本文など）ときは null を返す', async () => {
    const errorBlob = new Blob(['{"error":"not found"}'], { type: 'application/json' });
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({ ok: false, blob: () => Promise.resolve(errorBlob) })
    );
    const result = await fetchPreviewBlob('/api/inbox/collected/1/files/0');
    expect(result).toBeNull();
  });

  it('fetch 失敗時は null を返す', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('network error')));
    const result = await fetchPreviewBlob('blob:http://localhost/abc');
    expect(result).toBeNull();
  });
});
