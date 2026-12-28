import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import { BlobWriter, TextReader, ZipWriter } from '@zip.js/zip.js';
import { useLocalMediaUrl } from './useLocalMediaUrl';
import type { PendingRefSource } from '../../components/content-article/pendingRefPreviewContext';
import * as zipEntry from '../../utils/zipEntry';

async function makeZip(names: string[]): Promise<File> {
  const writer = new ZipWriter(new BlobWriter('application/zip'));
  for (const n of names) await writer.add(n, new TextReader(n));
  const blob = await writer.close();
  return new File([blob], 'a.zip', { type: 'application/zip' });
}

let seq = 0;
const created: string[] = [];
const revoked: string[] = [];

beforeEach(() => {
  seq = 0;
  created.length = 0;
  revoked.length = 0;
  vi.stubGlobal(
    'URL',
    Object.assign(URL, {
      createObjectURL: () => {
        const u = `blob:t${(seq += 1)}`;
        created.push(u);
        return u;
      },
      revokeObjectURL: (u: string) => revoked.push(u)
    })
  );
});
afterEach(() => vi.unstubAllGlobals());

const src = (over: Partial<PendingRefSource>): PendingRefSource => ({
  kind: 'image',
  file: new File(['x'], 'a.png'),
  displayName: 'a.png',
  ...over
});

describe('useLocalMediaUrl', () => {
  it('File はそのまま object URL にし、アンマウントで revoke する', async () => {
    const source = src({});
    const { result, unmount } = renderHook(() => useLocalMediaUrl(source));
    await waitFor(() => expect(result.current.url).toBe('blob:t1'));
    unmount();
    expect(revoked).toEqual(['blob:t1']);
  });

  it('同じ zip の複数 entry でも zip は 1 回しか開かない', async () => {
    const file = await makeZip(['1.png', '2.png']);
    const spy = vi.spyOn(zipEntry, 'openZipEntries');
    const s1 = src({ file, entryName: '1.png' });
    const s2 = src({ file, entryName: '2.png' });
    const a = renderHook(() => useLocalMediaUrl(s1));
    const b = renderHook(() => useLocalMediaUrl(s2));
    await waitFor(() => expect(a.result.current.url).not.toBeNull());
    await waitFor(() => expect(b.result.current.url).not.toBeNull());
    expect(spy).toHaveBeenCalledTimes(1);
    spy.mockRestore();
  });

  it('zip に無い entry は failed になる', async () => {
    const file = await makeZip(['1.png']);
    const source = src({ file, entryName: 'nope.png' });
    const { result } = renderHook(() => useLocalMediaUrl(source));
    await waitFor(() => expect(result.current.failed).toBe(true));
    expect(result.current.url).toBeNull();
  });

  it('参照の NFC の名前で、NFD の entry を引ける', async () => {
    const file = await makeZip(['が.png'.normalize('NFD')]);
    const source = src({ file, entryName: 'が.png'.normalize('NFC') });
    const { result } = renderHook(() => useLocalMediaUrl(source));
    await waitFor(() => expect(result.current.url).not.toBeNull());
  });

  it('source が null なら何も作らない', () => {
    const { result } = renderHook(() => useLocalMediaUrl(null));
    expect(result.current).toEqual({ url: null, failed: false });
    expect(created).toEqual([]);
  });
});
