import * as fs from 'fs';
import * as path from 'path';
import { ZipReader, BlobReader, Uint8ArrayWriter, type Entry } from '@zip.js/zip.js';
import { ScanSemaphore, withSem } from './storage/usage/walk';
import { MAX_ARCHIVE_ENTRY_COUNT, type ArchiveStats } from './archiveLimits';
import { logger } from './logger';

const ARCHIVE_EXTS = new Set(['.cbz', '.zip']);

/**
 * zip を同時に開く数の上限。
 *
 * 実測（248 個の cbz × 128 エントリ = 1.2GB、`getEntries()` を上限を変えて 3 回ずつ）:
 * 逐次 229ms に対し 2 で 216ms、4〜8 が最短の 205〜209ms、16 で 217ms、32 以上は
 * 234〜247ms で**むしろ遅い**。中央ディレクトリの解析は zip.js の単一スレッド JS なので、
 * 同時に開く数を増やしても解析は速くならず、待ち行列が深くなるだけ。
 * 一方で同じ計測のプロセス RSS は 16 以下なら 222〜226MB のところ、64 以上で 369〜434MB
 * まで膨らんだ（開きっぱなしの fd と中央ディレクトリのバッファがその分だけ同時に生きる）。
 * つまり上限を上げても**時間は縮まらず資源だけ増える**ため、最短だった 4〜8 の上側を採り、
 * ページキャッシュが冷えている時の I/O 待ちを重ねる余地として 8 を残す。
 * （比較: 走査は syscall が軽いので 32 / poppler は プロセス spawn なので 2）
 */
export const ARCHIVE_OPEN_CONCURRENCY = 8;

/**
 * プロセス全体で共有する zip オープンの並列度制限。
 *
 * リクエストごとに作らないこと — 詳細ページを複数開くと同時に走る本数だけ並列度が
 * 掛け算になり、上限を設けた意味が無くなる（`walk.ts` の ScanSemaphore と同じ理由）。
 * export しているのは、テストが「飽和した状態」を直接作れるようにするため
 * （件数と速さで重ねるテストは実処理が先に終わって落ちる。docs/lessons.md 参照）。
 */
export const archiveOpenSemaphore = new ScanSemaphore(ARCHIVE_OPEN_CONCURRENCY);

export function isArchiveFile(fileName: string): boolean {
  return ARCHIVE_EXTS.has(path.extname(fileName).toLowerCase());
}

/**
 * `?fileIndex=` の解釈結果。
 * - `all`: 未指定。作品の全アーカイブを開く（従来の挙動）
 * - `single`: その fileIndex 1 件だけ開く
 * - `invalid`: 非負整数として読めない。呼び出し側が 400 で落とす
 */
export type FileIndexSelection =
  { mode: 'all' } | { mode: 'single'; fileIndex: number } | { mode: 'invalid' };

/**
 * クエリ文字列の `fileIndex` を解釈する。
 *
 * 未指定を `all` に倒すのが必須条件（編集画面の useSlotArchiveEntries が全件版の消費者）。
 * 空文字・小数・負数・配列（`?fileIndex=1&fileIndex=2`）は `invalid`。
 * 「読めなかったら全件」に倒すと 1.3MB を黙って返してしまい、誤りが表に出ないため。
 */
export function parseFileIndexParam(raw: unknown): FileIndexSelection {
  if (raw === undefined) return { mode: 'all' };
  // 非負整数のみ許す。'1.5' / '-1' / '' / '1,2'（重複指定）は全てここで弾かれる
  if (typeof raw !== 'string' || !/^\d+$/.test(raw)) return { mode: 'invalid' };
  const fileIndex = Number(raw);
  if (!Number.isSafeInteger(fileIndex)) return { mode: 'invalid' };
  return { mode: 'single', fileIndex };
}

async function readArchiveEntries(filePath: string): Promise<{ name: string; size: number }[]> {
  let reader: ZipReader<Blob> | null = null;
  try {
    const blob = await fs.openAsBlob(filePath);
    reader = new ZipReader(new BlobReader(blob));
    // getEntries() は全件のオブジェクトを一度に作るので、数えながら読み上限で打ち切る。
    // 登録時の検査（inspectArchive）を通らない files / novel の zip もここへ来る
    const entries: Entry[] = [];
    for await (const e of reader.getEntriesGenerator()) {
      if (entries.length >= MAX_ARCHIVE_ENTRY_COUNT) {
        logger.warn('archiveEntries', 'Too many archive entries, listing omitted', {
          filePath,
          limit: MAX_ARCHIVE_ENTRY_COUNT
        });
        return [];
      }
      entries.push(e);
    }
    return entries
      .filter((e) => !e.directory)
      .map((e) => ({ name: path.basename(e.filename), size: e.uncompressedSize ?? 0 }))
      .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
  } catch {
    return [];
  } finally {
    await reader?.close().catch(() => {});
  }
}

export async function getArchiveEntries(
  filePath: string
): Promise<{ name: string; size: number }[]> {
  // 開いてから閉じるまでを丸ごと囲う（fd と中央ディレクトリのバッファが生きている区間）
  return withSem(archiveOpenSemaphore, () => readArchiveEntries(filePath));
}

export type ArchiveInspection = {
  entries: { name: string; size: number }[];
  stats: ArchiveStats;
};

async function readArchiveInspection(filePath: string): Promise<ArchiveInspection | null> {
  let reader: ZipReader<Blob> | null = null;
  try {
    const blob = await fs.openAsBlob(filePath);
    reader = new ZipReader(new BlobReader(blob));
    const all = await reader.getEntries();
    // 登録時の検査だけ、エントリ同士の領域の重なり（zip bomb の典型）を不正として弾く。
    // zip.js は getData の時点で検査する（Only なら中身は読まない）。件数超過は呼び出し側が
    // 先に落とすので、ここで 5 万件超のローカルヘッダを読まない
    if (all.length <= MAX_ARCHIVE_ENTRY_COUNT) {
      for (const e of all) {
        if (e.directory || !('getData' in e)) continue;
        await e.getData(new Uint8ArrayWriter(), { checkOverlappingEntryOnly: true });
      }
    }
    let totalUncompressedSize = 0;
    for (const e of all) totalUncompressedSize += e.uncompressedSize ?? 0;
    const entries = all
      .filter((e) => !e.directory)
      .map((e) => ({ name: path.basename(e.filename), size: e.uncompressedSize ?? 0 }))
      .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
    return {
      entries,
      stats: { entryCount: all.length, totalUncompressedSize, fileSize: blob.size }
    };
  } catch {
    // 壊れた zip / 重なったエントリは getArchiveEntries と同じく「読めない」として扱う
    return null;
  } finally {
    await reader?.close().catch(() => {});
  }
}

/** 登録時の検査用。getArchiveEntries に加えて件数・合計サイズ・ファイルサイズを返し、重なりも検査する */
export async function inspectArchive(filePath: string): Promise<ArchiveInspection | null> {
  return withSem(archiveOpenSemaphore, () => readArchiveInspection(filePath));
}
