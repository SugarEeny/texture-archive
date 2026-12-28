import type { Entry, BlobWriter } from '@zip.js/zip.js';
import type { ZipEntryInfo } from './fileUtils';
import { renderPdfPageToBlob } from './pdfClient';

export interface ZipEntries {
  names: string[];
  getText(name: string): Promise<string | null>;
  getBlob(name: string, mime?: string): Promise<Blob | null>;
}

/**
 * zip Blob を一度だけ開き、エントリ名一覧とテキスト/Blob 抽出を提供する（epub 展開用）。
 * @zip.js は重量ライブラリのため動的 import 規約に従いここで読み込む。
 */
export async function openZipEntries(data: Blob): Promise<ZipEntries> {
  const { ZipReader, BlobReader, BlobWriter, TextWriter } = await import('@zip.js/zip.js');
  const reader = new ZipReader(new BlobReader(data));
  const entries = await reader.getEntries();
  const byName = new Map(entries.filter((e) => !e.directory).map((e) => [e.filename, e]));
  return {
    names: [...byName.keys()],
    getText: async (name) => {
      const entry = byName.get(name);
      return entry ? entry.getData(new TextWriter()) : null;
    },
    getBlob: async (name, mime) => {
      const entry = byName.get(name);
      return entry ? entry.getData(new BlobWriter(mime)) : null;
    }
  };
}

export async function getZipEntryBlob(entry: Entry, writer: BlobWriter): Promise<Blob> {
  if (entry.directory) {
    throw new Error('directory entries have no file data');
  }
  return entry.getData(writer);
}

/**
 * ZipEntryInfo から Blob を抽出する統一インターフェース。
 * - PDF ページエントリ（pdfPage != null）: pdfClient.renderPdfPageToBlob を使用。
 * - zip/cbz エントリ: zip.js で当該エントリを抽出。
 */
export async function extractEntryBlob(
  archiveFile: File,
  entry: ZipEntryInfo,
  maxLongEdge = 2048
): Promise<Blob> {
  if (entry.pdfPage != null) {
    return renderPdfPageToBlob(archiveFile, entry.pdfPage, maxLongEdge);
  }
  const { ZipReader, BlobReader, BlobWriter } = await import('@zip.js/zip.js');
  const reader = new ZipReader(new BlobReader(archiveFile));
  const entries = await reader.getEntries();
  await reader.close();
  const target = entries.find((e) => e.filename === entry.name && !e.directory);
  if (!target) throw new Error(`Entry not found: ${entry.name}`);
  return getZipEntryBlob(target, new BlobWriter());
}
