/**
 * 責務: DB を正として ComicInfo.xml を組み立て、cbz へ実際に書き込む（Phase 3 の書き込み本体）。
 * 利用元: `server/routes/contents/comicInfoWrite.ts`（HTTP の関心は持たない。判別ユニオンで返す）/
 *   一括書き込みタスク（`runComicInfoBulkWrite`。`skipIfUpToDate` を付けてループで呼ぶ）。
 * 依存: loadComicInfoSource / buildComicInfoXml / comicInfoHash / comicInfoReader
 *   （readComicInfoExisting・verifyComicInfoConsistency）/ rewriteCbzWithComicInfo /
 *   cbzReader（countCbzImagePages）/ viewerPaging（resolvePageLocation）/ isContentProcessing。
 * 注意: 元の cbz を触るのは手順⑩の rename 1 回だけ。①〜⑨は tmpPath（cbz と同じディレクトリ。
 *   同一ファイルシステムで rename をアトミックにするため）にしか書かない。検証は必ず rename の
 *   前に行う。書き込み中に開いている fd（ビューアの読み取り中など）は rename 後も旧 inode を
 *   読み続けるため、途中経過を見せることはない。
 *   `skipIfUpToDate` は「記録したハッシュが今の内容と同じ **かつ cbz 側が mdc 製**」の時だけ
 *   `skipped-up-to-date` を返す。ハッシュ一致だけで飛ばすと「記録はあるが cbz に ComicInfo が
 *   無い」（差し替え等。ComicInfoStateRow が警告している状態）が永久に書かれないまま残る。
 */
import * as fs from 'fs';
import type { PrismaClient } from '../prismaClient';
import { logger } from '../logger';
import { isContentProcessing } from '../isContentProcessing';
import { resolvePageLocation } from '../viewerPaging';
import { countCbzImagePages } from '../cbzReader';
import { loadComicInfoSource } from './loadComicInfoSource';
import { buildComicInfoXml } from './buildComicInfoXml';
import { hashComicInfoXml } from './comicInfoHash';
import { readComicInfoExisting, verifyComicInfoConsistency } from './comicInfoReader';
import { rewriteCbzWithComicInfo } from './rewriteCbzWithComicInfo';
import type { ComicInfoExisting } from './comicInfoSource';

export type ApplyComicInfoWriteOptions = {
  overwriteForeign?: boolean;
  /** 一括用: 記録したハッシュが今の内容と同じで cbz 側も mdc 製なら作り直さない */
  skipIfUpToDate?: boolean;
};

export type ApplyComicInfoWriteResult =
  | {
      ok: true;
      status: 'written';
      writtenHash: string;
      writtenAt: Date;
      fileSize: number;
      existingBefore: ComicInfoExisting;
    }
  | { ok: true; status: 'skipped-foreign' }
  | { ok: true; status: 'skipped-up-to-date' }
  | {
      ok: false;
      reason:
        | 'not-found'
        | 'unsupported'
        | 'multi-file'
        | 'no-pages'
        | 'page-count-mismatch'
        | 'processing'
        | 'busy'
        | 'write-failed';
      message?: string;
    };

const WRITE_FAILED_MESSAGE =
  'ComicInfo.xml の書き込みに失敗しました。元の cbz は変更されていません。';

// プロセス内ロック（同一プロセス内の多重書き込みだけを防ぐ。複数プロセス構成は想定しない）
const locked = new Set<number>();

/** テスト専用: busy を状態から直接占有する（排他のテストは状態を直接作る。docs/lessons.md 参照） */
export function _lockForTest(contentId: number): void {
  locked.add(contentId);
}

/** テスト専用: `_lockForTest` の後始末 */
export function _unlockForTest(contentId: number): void {
  locked.delete(contentId);
}

const CBZ_TARGET_SELECT = {
  contentTypeId: true,
  path: true,
  contentFiles: { select: { fileIndex: true, fileName: true, length: true } }
} as const;

/** cbz の絶対パスと、書き込み後に fileSize を更新する対象行の fileIndex を求める */
async function resolveCbzTarget(
  db: PrismaClient,
  contentId: number,
  dataDir: string
): Promise<{ absolutePath: string; fileIndex: number } | null> {
  const content = await db.content.findUnique({
    where: { id: contentId },
    select: CBZ_TARGET_SELECT
  });
  if (!content) return null;
  const first = content.contentFiles[0];
  if (!first) return null;
  try {
    const { absolutePath } = resolvePageLocation(content, 1, dataDir);
    return { absolutePath, fileIndex: first.fileIndex };
  } catch {
    // loadComicInfoSource が先に対象判定を通しているため通常は起きないが、念のため縮退する
    return null;
  }
}

/** 作り直した tmp cbz が「壊れていないか」を rename の前に確かめる */
async function verifyRebuiltCbz(
  tmpPath: string,
  expectedPages: number,
  copiedImages: number
): Promise<boolean> {
  if (copiedImages !== expectedPages) return false;
  if ((await countCbzImagePages(tmpPath)) !== expectedPages) return false;
  return verifyComicInfoConsistency(tmpPath, expectedPages);
}

function buildTmpPath(cbzPath: string): string {
  return `${cbzPath}.mdc-tmp-${process.pid}-${Date.now()}`;
}

/** fileSize（実サイズ）と comicInfoWrittenHash/At を書く。互いに独立した更新なので並列化する */
async function recordWrittenState(
  db: PrismaClient,
  contentId: number,
  fileIndex: number,
  cbzPath: string,
  writtenHash: string
): Promise<{ fileSize: number; writtenAt: Date }> {
  const stat = await fs.promises.stat(cbzPath);
  const writtenAt = new Date();
  await Promise.all([
    db.contentFile.update({
      where: { contentId_fileIndex: { contentId, fileIndex } },
      data: { fileSize: BigInt(stat.size) }
    }),
    db.content.update({
      where: { id: contentId },
      data: { comicInfoWrittenHash: writtenHash, comicInfoWrittenAt: writtenAt }
    })
  ]);
  return { fileSize: stat.size, writtenAt };
}

/**
 * 手順⑧〜⑩（tmp への作り直し → 検証 → rename）と⑪（DB 記録）。
 * rename 成功後の DB 記録失敗はここでは拾わない（cbz は既に置き換わっているため
 * 「元の cbz は変更されていません」と言えなくなる）。呼び出し元へ例外のまま投げ、
 * cbz と DB のハッシュが食い違ったまま握りつぶさないようにする。
 */
async function writeAndRecord(
  db: PrismaClient,
  contentId: number,
  cbzPath: string,
  fileIndex: number,
  xml: string,
  currentHash: string,
  expectedPages: number,
  existingBefore: ComicInfoExisting
): Promise<ApplyComicInfoWriteResult> {
  let tmpPath: string | null = buildTmpPath(cbzPath);
  try {
    const { copiedImages } = await rewriteCbzWithComicInfo({ srcPath: cbzPath, tmpPath, xml });
    if (!(await verifyRebuiltCbz(tmpPath, expectedPages, copiedImages))) {
      return { ok: false, reason: 'write-failed', message: WRITE_FAILED_MESSAGE };
    }
    await fs.promises.rename(tmpPath, cbzPath);
    tmpPath = null; // 置き換え完了。以降クリーンアップ対象は無い
  } catch (err) {
    logger.warn('comicInfo', 'Failed to write ComicInfo.xml', {
      contentId,
      cbzPath,
      error: err instanceof Error ? err.message : String(err)
    });
    return { ok: false, reason: 'write-failed', message: WRITE_FAILED_MESSAGE };
  } finally {
    if (tmpPath) await fs.promises.unlink(tmpPath).catch(() => {});
  }

  const { fileSize, writtenAt } = await recordWrittenState(
    db,
    contentId,
    fileIndex,
    cbzPath,
    currentHash
  );
  return {
    ok: true,
    status: 'written',
    writtenHash: currentHash,
    writtenAt,
    fileSize,
    existingBefore
  };
}

async function performWrite(
  db: PrismaClient,
  contentId: number,
  dataDir: string,
  opts: ApplyComicInfoWriteOptions
): Promise<ApplyComicInfoWriteResult> {
  if (await isContentProcessing(dataDir, contentId)) {
    return { ok: false, reason: 'processing' };
  }

  const loaded = await loadComicInfoSource(db, contentId, dataDir);
  if (!loaded) return { ok: false, reason: 'not-found' };
  if (!loaded.ok) return { ok: false, reason: loaded.reason };
  const { source } = loaded;

  const { xml } = buildComicInfoXml(source);
  const currentHash = hashComicInfoXml(xml);

  const target = await resolveCbzTarget(db, contentId, dataDir);
  if (!target) return { ok: false, reason: 'not-found' };
  const { absolutePath: cbzPath, fileIndex } = target;

  const existingBefore = await readComicInfoExisting(cbzPath);
  if (existingBefore === 'foreign' && !opts.overwriteForeign) {
    return { ok: true, status: 'skipped-foreign' };
  }
  if (opts.skipIfUpToDate && loaded.writtenHash === currentHash && existingBefore === 'mdc') {
    return { ok: true, status: 'skipped-up-to-date' };
  }

  // DB と実体が食い違ったまま焼くと必ず不整合な ComicInfo になるため、書き込み失敗とは
  // 区別して先に弾く（cbz 実体が無ければ null !== length で同じ扱いに縮退する）
  if ((await countCbzImagePages(cbzPath)) !== source.pages.length) {
    return { ok: false, reason: 'page-count-mismatch' };
  }

  return writeAndRecord(
    db,
    contentId,
    cbzPath,
    fileIndex,
    xml,
    currentHash,
    source.pages.length,
    existingBefore
  );
}

export async function applyComicInfoWrite(
  db: PrismaClient,
  contentId: number,
  dataDir: string,
  opts: ApplyComicInfoWriteOptions = {}
): Promise<ApplyComicInfoWriteResult> {
  if (locked.has(contentId)) return { ok: false, reason: 'busy' };
  locked.add(contentId);
  try {
    return await performWrite(db, contentId, dataDir, opts);
  } finally {
    locked.delete(contentId);
  }
}
