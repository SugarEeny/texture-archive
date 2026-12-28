import { describe, it, expect, vi, afterEach } from 'vitest';
import type { FileSlot } from '../utils/fileUtils';
import { CLIENT_ID_HEADER } from '../types/serverEvents';
import { getClientId } from '../utils/clientId';
import { uploadVariantThumbnails } from './uploadVariantThumbnails';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('uploadVariantThumbnails', () => {
  it('thumbnailFile のあるスロットに POST /api/contents/:id/thumbnail を送信する', async () => {
    const mockFetch = vi.fn().mockResolvedValue({ ok: true });
    vi.stubGlobal('fetch', mockFetch);

    const file = new File(['data'], 'thumb.jpg', { type: 'image/jpeg' });
    const fileSlots: FileSlot[] = [
      { id: 'main', type: 'main', files: [], label: '', contentTypeId: '' },
      { id: 'v1', type: 'variant', files: [], label: 'v1', contentTypeId: '', thumbnailFile: file }
    ];

    await uploadVariantThumbnails([{ slotIndex: 1, id: 42 }], fileSlots);

    expect(mockFetch).toHaveBeenCalledOnce();
    expect(mockFetch).toHaveBeenCalledWith('/api/contents/42/thumbnail', {
      method: 'POST',
      headers: { 'Content-Type': 'image/jpeg', [CLIENT_ID_HEADER]: getClientId() },
      body: file,
      credentials: 'include'
    });
  });

  it('thumbnailFile がないスロットは fetch を呼ばない', async () => {
    const mockFetch = vi.fn();
    vi.stubGlobal('fetch', mockFetch);

    const fileSlots: FileSlot[] = [
      { id: 'main', type: 'main', files: [], label: '', contentTypeId: '' }
    ];

    await uploadVariantThumbnails([{ slotIndex: 0, id: 1 }], fileSlots);

    expect(mockFetch).not.toHaveBeenCalled();
  });

  it('variantIds が空の場合は何もしない', async () => {
    const mockFetch = vi.fn();
    vi.stubGlobal('fetch', mockFetch);

    await uploadVariantThumbnails([], []);

    expect(mockFetch).not.toHaveBeenCalled();
  });

  it('複数バリアントを並列送信する', async () => {
    const mockFetch = vi.fn().mockResolvedValue({ ok: true });
    vi.stubGlobal('fetch', mockFetch);

    const file1 = new File(['a'], 'a.jpg', { type: 'image/jpeg' });
    const file2 = new File(['b'], 'b.png', { type: 'image/png' });
    const fileSlots: FileSlot[] = [
      { id: 'main', type: 'main', files: [], label: '', contentTypeId: '' },
      {
        id: 'v1',
        type: 'variant',
        files: [],
        label: 'v1',
        contentTypeId: '',
        thumbnailFile: file1
      },
      { id: 'v2', type: 'variant', files: [], label: 'v2', contentTypeId: '', thumbnailFile: file2 }
    ];

    await uploadVariantThumbnails(
      [
        { slotIndex: 1, id: 10 },
        { slotIndex: 2, id: 20 }
      ],
      fileSlots
    );

    expect(mockFetch).toHaveBeenCalledTimes(2);
    expect(mockFetch).toHaveBeenCalledWith(
      '/api/contents/10/thumbnail',
      expect.objectContaining({ body: file1 })
    );
    expect(mockFetch).toHaveBeenCalledWith(
      '/api/contents/20/thumbnail',
      expect.objectContaining({ body: file2 })
    );
  });

  it('thumbnailFile が null のスロットはスキップする', async () => {
    const mockFetch = vi.fn();
    vi.stubGlobal('fetch', mockFetch);

    const fileSlots: FileSlot[] = [
      { id: 'v1', type: 'variant', files: [], label: 'v1', contentTypeId: '', thumbnailFile: null }
    ];

    await uploadVariantThumbnails([{ slotIndex: 0, id: 99 }], fileSlots);

    expect(mockFetch).not.toHaveBeenCalled();
  });
});
