import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import { useEntryPreview } from './useEntryPreview';
import type { ThumbnailSubject } from './resolveThumbnailChoice';

vi.mock('../../utils/zipEntry', () => ({ extractEntryBlob: vi.fn() }));
import { extractEntryBlob } from '../../utils/zipEntry';

const zip = new File(['x'], 'a.zip');
const entry = (entryName: string, pdfPage?: number): ThumbnailSubject => ({
  kind: 'entry',
  archiveFile: zip,
  entryName,
  entrySize: 3,
  pdfPage
});

let seq = 0;
const revoke = vi.fn();
beforeEach(() => {
  vi.clearAllMocks();
  seq = 0;
  vi.stubGlobal('URL', { createObjectURL: vi.fn(() => `blob:e${++seq}`), revokeObjectURL: revoke });
});

describe('useEntryPreview', () => {
  it('エントリ以外・null は idle で展開しない', () => {
    const file: ThumbnailSubject = { kind: 'file', file: new File(['x'], 'a.jpg') };
    expect(renderHook(() => useEntryPreview(file)).result.current.status).toBe('idle');
    expect(renderHook(() => useEntryPreview(null)).result.current.status).toBe('idle');
    expect(extractEntryBlob).not.toHaveBeenCalled();
  });

  it('画像でも PDF ページでもないエントリは展開しない', () => {
    const { result } = renderHook(() => useEntryPreview(entry('readme.txt')));
    expect(result.current.status).toBe('idle');
    expect(extractEntryBlob).not.toHaveBeenCalled();
  });

  it('展開中は loading → 完了で previewUrl と blob', async () => {
    const blob = new Blob(['img']);
    vi.mocked(extractEntryBlob).mockResolvedValue(blob);
    const { result } = renderHook(() => useEntryPreview(entry('p1.jpg')));
    expect(result.current.status).toBe('loading');
    await waitFor(() => expect(result.current.status).toBe('ready'));
    expect(result.current).toMatchObject({ previewUrl: 'blob:e1', blob });
    expect(extractEntryBlob).toHaveBeenCalledWith(zip, {
      name: 'p1.jpg',
      size: 3,
      pdfPage: undefined
    });
  });

  it('PDF ページは pdfPage を渡して展開', async () => {
    vi.mocked(extractEntryBlob).mockResolvedValue(new Blob(['x']));
    renderHook(() => useEntryPreview(entry('ページ 2', 2)));
    await waitFor(() =>
      expect(extractEntryBlob).toHaveBeenCalledWith(zip, { name: 'ページ 2', size: 3, pdfPage: 2 })
    );
  });

  it('切り替えで前の URL を revoke・アンマウントでも revoke', async () => {
    vi.mocked(extractEntryBlob).mockResolvedValue(new Blob(['x']));
    const { result, rerender, unmount } = renderHook(({ s }) => useEntryPreview(s), {
      initialProps: { s: entry('a.jpg') }
    });
    await waitFor(() => expect(result.current.previewUrl).toBe('blob:e1'));
    rerender({ s: entry('b.jpg') });
    expect(revoke).toHaveBeenCalledWith('blob:e1');
    expect(result.current.status).toBe('loading');
    await waitFor(() => expect(result.current.previewUrl).toBe('blob:e2'));
    unmount();
    expect(revoke).toHaveBeenCalledWith('blob:e2');
  });

  it('展開途中で選択が変わったら前の結果は入れず URL も作らない', async () => {
    let resolveFirst!: (b: Blob) => void;
    vi.mocked(extractEntryBlob)
      .mockImplementationOnce(() => new Promise((r) => (resolveFirst = r)))
      .mockResolvedValueOnce(new Blob(['second']));
    const { result, rerender } = renderHook(({ s }) => useEntryPreview(s), {
      initialProps: { s: entry('a.jpg') }
    });
    rerender({ s: entry('b.jpg') });
    await waitFor(() => expect(result.current.status).toBe('ready'));
    expect(result.current.previewUrl).toBe('blob:e1');
    resolveFirst(new Blob(['first']));
    await Promise.resolve();
    expect(result.current.previewUrl).toBe('blob:e1');
    expect(URL.createObjectURL).toHaveBeenCalledTimes(1);
  });

  it('展開に失敗したら error', async () => {
    vi.mocked(extractEntryBlob).mockRejectedValue(new Error('boom'));
    const { result } = renderHook(() => useEntryPreview(entry('p.jpg')));
    await waitFor(() => expect(result.current.status).toBe('error'));
    expect(result.current.previewUrl).toBeNull();
  });
});
