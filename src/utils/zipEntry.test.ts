import { describe, it, expect, vi } from 'vitest';
import type { Entry } from '@zip.js/zip.js';
import { BlobWriter } from '@zip.js/zip.js';
import { getZipEntryBlob, extractEntryBlob } from './zipEntry';
import type { ZipEntryInfo } from './fileUtils';

vi.mock('./pdfClient', () => ({
  renderPdfPageToBlob: vi.fn().mockResolvedValue(new Blob(['pdf-rendered'], { type: 'image/jpeg' }))
}));

function makeFileEntry(getData: (w: unknown) => Promise<Blob>): Entry {
  return { directory: false, getData } as unknown as Entry;
}

const directoryEntry: Entry = { directory: true } as unknown as Entry;

describe('getZipEntryBlob', () => {
  it('directory エントリは throw する', async () => {
    await expect(getZipEntryBlob(directoryEntry, new BlobWriter())).rejects.toThrow();
  });

  it('getData を呼び出して Blob を返す', async () => {
    const expected = new Blob(['hello']);
    const entry = makeFileEntry(async () => expected);
    const result = await getZipEntryBlob(entry, new BlobWriter());
    expect(result).toBe(expected);
  });

  it('getData の引数に writer が渡される', async () => {
    const writer = new BlobWriter();
    let captured: unknown;
    const entry = makeFileEntry(async (w) => {
      captured = w;
      return new Blob();
    });
    await getZipEntryBlob(entry, writer);
    expect(captured).toBe(writer);
  });
});

describe('extractEntryBlob', () => {
  const pdfEntry = (page: number): ZipEntryInfo => ({
    name: `ページ ${page}`,
    size: 0,
    pdfPage: page
  });
  const imgEntry = (name: string): ZipEntryInfo => ({ name, size: 0 });

  it('pdfPage が設定されているエントリは renderPdfPageToBlob に委譲する', async () => {
    const { renderPdfPageToBlob } = await import('./pdfClient');
    vi.mocked(renderPdfPageToBlob).mockResolvedValueOnce(
      new Blob(['page'], { type: 'image/jpeg' })
    );

    const file = new File(['data'], 'book.pdf');
    const result = await extractEntryBlob(file, pdfEntry(3));
    expect(vi.mocked(renderPdfPageToBlob)).toHaveBeenCalledWith(file, 3, expect.any(Number));
    expect(result).toBeInstanceOf(Blob);
  });

  it('zip エントリは zip パスを通る（renderPdfPageToBlob を呼ばない）', async () => {
    // @zip.js/zip.js をモックして zip パスが走ることを確認
    const { renderPdfPageToBlob } = await import('./pdfClient');
    vi.mocked(renderPdfPageToBlob).mockClear();

    // zip は実際には読めないので失敗するが、pdf ルートが走らないことを確認
    const file = new File(['PK'], 'comic.cbz');
    await extractEntryBlob(file, imgEntry('001.jpg')).catch(() => {});
    expect(vi.mocked(renderPdfPageToBlob)).not.toHaveBeenCalled();
  });
});
