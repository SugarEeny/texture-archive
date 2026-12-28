import * as fs from 'fs';
import path from 'path';
import { Writable } from 'stream';
import { ZipReader, BlobReader, type FileEntry } from '@zip.js/zip.js';

/** 開いたエントリ。`stream` で書き出し、終わったら必ず `close` する */
export type ArchiveEntryHandle = {
  /** 宣言された展開後サイズ（Content-Length 用） */
  size: number;
  /** 中身を dest へ流す。dest 自体は閉じない（呼び出し側が end する） */
  stream: (dest: Writable) => Promise<void>;
  close: () => Promise<void>;
};

/**
 * cbz/zip の中から1エントリだけ開く。
 *
 * `fs.openAsBlob` 経由なのでファイル全体は読まない（central directory と
 * 対象エントリだけを読む）。`cbzReader.ts` と同じランダムアクセス方式。
 *
 * 中身はメモリに丸ごと載せず、zip.js の getData へ WritableStream を渡して流す。
 * files の zip の正規の巨大エントリでも落とせるよう、宣言サイズの上限は掛けない
 * （zip.js は宣言サイズを超えて展開しないので、嘘の小さな宣言での爆発は起きない）。
 *
 * 一覧を返す `getArchiveEntries` がベース名で見せているため、引く側もベース名で合わせる。
 * 呼び出し側から渡る name は URL 由来なので、必ずベース名化してから突き合わせる
 * （`../` のような指定でアーカイブ外を触られないようにするため）。
 */
export async function openArchiveEntry(
  filePath: string,
  name: string
): Promise<ArchiveEntryHandle | null> {
  const wanted = path.basename(name);
  let reader: ZipReader<Blob> | null = null;
  try {
    const blob = await fs.openAsBlob(filePath);
    reader = new ZipReader(new BlobReader(blob));
    const entries = await reader.getEntries();
    const target = entries.find(
      (e): e is FileEntry => !e.directory && 'getData' in e && path.basename(e.filename) === wanted
    );
    if (!target) {
      await reader.close().catch(() => {});
      return null;
    }
    const opened = reader;
    return {
      size: target.uncompressedSize,
      stream: async (dest) => {
        await target.getData(Writable.toWeb(dest), { preventClose: true });
      },
      close: () => opened.close().catch(() => {})
    };
  } catch {
    // 壊れた zip / 読めないファイルは「無い」として扱う
    await reader?.close().catch(() => {});
    return null;
  }
}
