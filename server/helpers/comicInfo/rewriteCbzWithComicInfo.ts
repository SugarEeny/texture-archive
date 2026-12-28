// cbz を（再圧縮せず）作り直し、ComicInfo.xml を差し替えたコピーを tmpPath に書く。
// 利用元: Phase 3 の cbz 書き込み（applyComicInfoWrite、次段）。srcPath は読むだけで一切変更しない。
// 依存: @zip.js/zip.js（passThrough でエントリをストリーム複製。archiver は使わない —
//   deflate 済みエントリを再圧縮すると容量が膨らむため。実測は親が確認済み）。
// 注意: 失敗時は tmpPath を自分でベストエフォート unlink してから throw する。
//   暗号化エントリは passThrough が復号情報を素通しできないため throw で弾く。
import * as fs from 'fs';
import path from 'path';
import { Writable } from 'stream';
import {
  ZipReader,
  ZipWriter,
  BlobReader,
  Uint8ArrayReader,
  type Entry,
  type FileEntry
} from '@zip.js/zip.js';
import { isImageFileName } from '../storage';
import { logger } from '../logger';

function isFileEntry(e: Entry): e is FileEntry {
  return !e.directory && 'getData' in e;
}

/** 既存の ComicInfo.xml（階層・大小文字を問わず）は複製から除く */
function isComicInfoEntry(e: Entry): boolean {
  return path.basename(e.filename).toLowerCase() === 'comicinfo.xml';
}

/** passThrough で複製するエントリに渡す add() オプション（メタデータを保存する） */
function toPassThroughOptions(e: FileEntry) {
  return {
    passThrough: true as const,
    compressionMethod: e.compressionMethod,
    uncompressedSize: e.uncompressedSize,
    signature: e.signature,
    lastModDate: e.lastModDate
  };
}

/**
 * passThrough は暗号化データを復号せずそのまま流すため、複製すると復号情報（パスワード）が
 * 失われたコピーになってしまう。黙って壊すより throw で弾く。
 * 実物の暗号化 cbz を用意しづらいため、この判定だけを純関数として切り出しテストする。
 */
export function assertNotEncrypted(entry: Pick<FileEntry, 'filename' | 'encrypted'>): void {
  if (entry.encrypted) {
    throw new Error(`encrypted entry not supported: ${entry.filename}`);
  }
}

async function copyEntry(writer: ZipWriter<unknown>, entry: FileEntry): Promise<void> {
  assertNotEncrypted(entry);
  const ts = new TransformStream<Uint8Array, Uint8Array>();
  const getDataDone = entry.getData(ts.writable, { passThrough: true });
  // writer.add 側が（出力先の書き込み失敗などで）先に reject すると、この Promise は
  // 誰にも await されないまま拒否されうるため、unhandled rejection を防ぐ空の catch を張る。
  // 実際のエラーは writer.add の reject を通じて呼び出し元に伝わる。
  getDataDone.catch(() => {});
  await writer.add(entry.filename, ts.readable, toPassThroughOptions(entry));
  await getDataDone;
}

export async function rewriteCbzWithComicInfo(input: {
  srcPath: string;
  tmpPath: string;
  xml: string;
}): Promise<{ copiedImages: number; copiedEntries: number }> {
  const { srcPath, tmpPath, xml } = input;
  let reader: ZipReader<Blob> | null = null;
  let out: fs.WriteStream | null = null;
  try {
    reader = new ZipReader(new BlobReader(await fs.openAsBlob(srcPath)));
    out = fs.createWriteStream(tmpPath);
    // writer.close() が投げても out の 'finish' は待てるよう、書き込み開始前にリスナーを張る。
    // 別経路（writer.add 等）で先に throw した場合、この Promise は誰にも await されないまま
    // 拒否されうるため、実際の待受とは別に空の catch を張って unhandled rejection を防ぐ。
    const outFinished = new Promise<void>((resolve, reject) => {
      out?.on('finish', resolve);
      out?.on('error', reject);
    });
    outFinished.catch(() => {});
    const writer = new ZipWriter(Writable.toWeb(out) as WritableStream<Uint8Array>, {
      level: 0
    });

    await writer.add('ComicInfo.xml', new Uint8ArrayReader(new TextEncoder().encode(xml)), {
      level: 0
    });

    let copiedImages = 0;
    let copiedEntries = 0;
    for (const entry of await reader.getEntries()) {
      if (entry.directory || !isFileEntry(entry)) continue; // 空フォルダは複製せず落ちるだけ
      if (isComicInfoEntry(entry)) continue;
      await copyEntry(writer, entry);
      copiedEntries += 1;
      if (isImageFileName(path.basename(entry.filename))) copiedImages += 1;
    }

    await writer.close();
    await outFinished;
    await reader.close();

    return { copiedImages, copiedEntries };
  } catch (err) {
    logger.warn('comicInfo', 'Failed to rebuild the CBZ', {
      srcPath,
      tmpPath,
      error: err instanceof Error ? err.message : String(err)
    });
    await reader?.close().catch(() => {});
    out?.destroy();
    await fs.promises.unlink(tmpPath).catch(() => {});
    throw err;
  }
}
