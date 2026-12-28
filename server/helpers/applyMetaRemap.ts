/**
 * RebuildLayout を使って progress / imageMeta 等を DB 上で再マップする（ブックマークは bookmarkCarry）。
 * - kept ページ: 新アンカー・新ページ番号へ更新
 * - 未マッチページ / アンカー無し旧来行: 削除
 * - new ページ: imageMeta は persistImageMetas で新規計算
 *
 * applyMetaRemap の構造:
 *   Phase 1 ($transaction) — progress/imageMeta の DB 再マップを原子化
 *     途中で throw が発生しても全テーブルがロールバックされ不整合が残らない
 *   Phase 2 (tx 外) — 新規ページの pHash 計算（低速 I/O・非クリティカル）
 *     tx 内で長時間 I/O を行うと SQLite 書込ロックを保持するため外出しにする
 */
import * as fs from 'fs';
import * as path from 'path';
import { type PrismaClient, type Prisma } from './prismaClient';
import type { RebuildLayout } from './slotRebuild';
import {
  remapProgressByLayout,
  remapImageMetaByLayout,
  remapVideoMomentsByLayout,
  collapseDuplicateTargets
} from './remapByLayout';
import { persistImageMetas } from './imageMetaCompute';
import { iterateCbzImageBuffers, listCbzImageNames } from './cbzReader';
import { isPageImageFileName } from './renderedImage/renderedImageKinds';
import { readImageFileForSharp } from './renderedImage/readImageSource';
import { RenderedImageError } from './renderedImage/renderedImageError';
import { isImageContentType } from './finalizeValidation';
import { logger } from './logger';

/**
 * ページを持たない作品（動画・音声・小説など、画像系以外）の RebuildLayout 後 remap。ブックマークは bookmarkCarry が付け替える。
 * 注釈・進捗の ms 値を保持したまま fileIndex を付け替え、削除ファイル分を除去する。
 */
async function applyVideoMomentsRemap(
  contentId: number,
  layout: RebuildLayout,
  tx: Prisma.TransactionClient
) {
  // 注釈（@@unique([contentId, fileIndex, entryIndex]) → 2段階 update）
  const annotations = await tx.contentAnnotation.findMany({
    where: { contentId },
    select: { id: true, fileIndex: true, filePath: true, fileName: true }
  });
  if (annotations.length > 0) {
    const { updates, deletes } = remapVideoMomentsByLayout(annotations, layout);
    if (deletes.length > 0)
      await tx.contentAnnotation.deleteMany({ where: { id: { in: deletes } } });
    for (let i = 0; i < updates.length; i++) {
      await tx.contentAnnotation.update({
        where: { id: updates[i].id },
        data: { fileIndex: -(i + 1) }
      });
    }
    for (const u of updates) {
      await tx.contentAnnotation.update({
        where: { id: u.id },
        data: { fileIndex: u.fileIndex, filePath: u.filePath }
      });
    }
  }

  // 進捗（@@unique([contentId, fileIndex]) → 2段階 update）
  const progresses = await tx.contentProgress.findMany({
    where: { contentId },
    select: { id: true, fileIndex: true, filePath: true, fileName: true }
  });
  if (progresses.length > 0) {
    const { updates, deletes } = remapVideoMomentsByLayout(progresses, layout);
    if (deletes.length > 0) await tx.contentProgress.deleteMany({ where: { id: { in: deletes } } });
    for (let i = 0; i < updates.length; i++) {
      await tx.contentProgress.update({
        where: { id: updates[i].id },
        data: { fileIndex: -(i + 1) }
      });
    }
    for (const u of updates) {
      await tx.contentProgress.update({
        where: { id: u.id },
        data: { fileIndex: u.fileIndex, filePath: u.filePath }
      });
    }
  }
}

async function applyProgressRemap(
  contentId: number,
  layout: RebuildLayout,
  tx: Prisma.TransactionClient
) {
  const progresses = await tx.contentProgress.findMany({
    where: { contentId },
    select: { id: true, position: true, fileIndex: true, filePath: true, fileName: true }
  });
  if (progresses.length === 0) return;
  const { updates, deletes } = remapProgressByLayout(progresses, layout);

  // 削除を先に実行して fileIndex を解放（残存削除行との衝突を防ぐ）
  if (deletes.length > 0) await tx.contentProgress.deleteMany({ where: { id: { in: deletes } } });

  // 2段階 update でユニーク制約 (content_id, file_index) 衝突を回避:
  //   Phase 1 — 全 update を相異なる負値 fileIndex へ退避（最終値 0..N-1 と交差しない）
  //   Phase 2 — 最終値に確定（全行退避済みのため任意の置換でも衝突しない）
  for (let i = 0; i < updates.length; i++) {
    await tx.contentProgress.update({
      where: { id: updates[i].id },
      data: { fileIndex: -(i + 1) }
    });
  }
  for (const u of updates) {
    await tx.contentProgress.update({
      where: { id: u.id },
      data: {
        position: u.position,
        fileIndex: u.fileIndex,
        filePath: u.filePath,
        fileName: u.fileName
      }
    });
  }
}

/**
 * imageMeta の DB 再マップのみ（carry/collapse/delete）。
 * 新規ページの pHash 計算は含まない（tx 外の computeNewPageImageMetas に委譲）。
 */
async function applyImageMetaRemapDb(
  contentId: number,
  layout: RebuildLayout,
  tx: Prisma.TransactionClient
) {
  const metas = await tx.imageMeta.findMany({
    where: { contentId },
    select: { id: true, fileIndex: true, entryIndex: true, filePath: true, fileName: true }
  });

  const { carries: rawCarries, deletes: rawDeletes } = remapImageMetaByLayout(metas, layout);
  // 同一ターゲット (fileIndex, entryIndex) が重複する carry を collapse
  // → 2倍化した cbz の破損 imageMeta を自己修復する
  const { carries, deletes } = collapseDuplicateTargets(rawCarries, rawDeletes);

  if (deletes.length > 0) await tx.imageMeta.deleteMany({ where: { id: { in: deletes } } });

  // 2段階 update でユニーク制約衝突を回避:
  //   Phase 1 — 全 carry を相異なる負値へ退避（0..N-1 の最終値と交差しない）
  //   Phase 2 — 最終値に確定（全行が負値に退避済みのため任意の置換でも衝突しない）
  for (let i = 0; i < carries.length; i++) {
    await tx.imageMeta.update({
      where: { id: carries[i].id },
      data: { entryIndex: -(i + 1) }
    });
  }
  for (const c of carries) {
    await tx.imageMeta.update({
      where: { id: c.id },
      data: {
        fileIndex: c.fileIndex,
        entryIndex: c.entryIndex,
        filePath: c.filePath,
        fileName: c.fileName
      }
    });
  }
}

/**
 * 新規ページの pHash を計算して imageMeta に追加する（tx 外・低速 I/O）。
 * new ページが無い場合は何もしない。
 */
async function computeNewPageImageMetas(
  contentId: number,
  layout: RebuildLayout,
  savedPath: string,
  db: PrismaClient
) {
  const newPages = layout.filter((p) => p.source.kind === 'new');
  if (newPages.length === 0) return;

  if (newPages[0].entryIndex !== null) {
    // archive モード: rebuilt cbz から新エントリだけ読む
    const cbzPath = path.join(savedPath, newPages[0].newFilePath);
    if (!fs.existsSync(cbzPath)) return;
    const newEntryIndices = new Set(newPages.map((p) => p.entryIndex!));
    const cbzNames = await listCbzImageNames(cbzPath).catch(() => null as string[] | null);
    if (!cbzNames) return;
    // entryIndex → page の Map（ループ内 find の O(n²) を解消）
    const pageByEntryIndex = new Map(newPages.map((p) => [p.entryIndex, p]));
    const sources = [];
    let idx = 0;
    for await (const entry of iterateCbzImageBuffers(cbzPath)) {
      if (newEntryIndices.has(idx)) {
        const page = pageByEntryIndex.get(idx)!;
        sources.push({
          fileIndex: page.fileIndex,
          entryIndex: idx,
          buffer: entry.buffer,
          filePath: page.newFilePath,
          fileName: entry.name
        });
      }
      idx++;
    }
    await persistImageMetas(db, contentId, sources);
  } else {
    // files モード: 新規ファイルを直接読む。psd/clip は描画マスタ経由（readImageFileForSharp）。
    // 描画できないページは genSavedImages（登録時）と同じく飛ばし、再構築は止めない
    const sources = [];
    for (const page of newPages) {
      const absPath = path.join(savedPath, page.newFilePath);
      if (!fs.existsSync(absPath) || !isPageImageFileName(page.newFilePath)) continue;
      const buffer = await readPageBufferOrSkip(absPath);
      if (!buffer) continue;
      sources.push({
        fileIndex: page.fileIndex,
        entryIndex: null as number | null,
        buffer,
        filePath: page.newFilePath,
        fileName: null as string | null
      });
    }
    if (sources.length > 0) await persistImageMetas(db, contentId, sources);
  }
}

/**
 * ContentAnnotation の DB 再マップ（kept ページ: アンカー更新 / 未マッチ: 削除）。
 * タグ(ContentAnnotationTag)は Cascade で行の carry/delete に追従するため個別操作不要。
 * new ページには注釈なし = 何もしない。
 */
async function applyPageAnnotationRemap(
  contentId: number,
  layout: RebuildLayout,
  tx: Prisma.TransactionClient
) {
  const annotations = await tx.contentAnnotation.findMany({
    where: { contentId },
    select: { id: true, fileIndex: true, entryIndex: true, filePath: true, fileName: true }
  });
  if (annotations.length === 0) return;

  const { carries: rawCarries, deletes: rawDeletes } = remapImageMetaByLayout(annotations, layout);
  // 同一ターゲット (fileIndex, entryIndex) の重複を collapse（先頭優先）
  const { carries, deletes } = collapseDuplicateTargets(rawCarries, rawDeletes);

  if (deletes.length > 0) await tx.contentAnnotation.deleteMany({ where: { id: { in: deletes } } });

  // 2段階 update でユニーク制約 (contentId, fileIndex, entryIndex) 衝突を回避
  for (let i = 0; i < carries.length; i++) {
    await tx.contentAnnotation.update({
      where: { id: carries[i].id },
      data: { entryIndex: -(i + 1) }
    });
  }
  for (const c of carries) {
    await tx.contentAnnotation.update({
      where: { id: c.id },
      data: {
        fileIndex: c.fileIndex,
        entryIndex: c.entryIndex,
        filePath: c.filePath,
        fileName: c.fileName
      }
    });
  }
}

/**
 * ContentPageAttribute（ComicInfo <Page> 相当）の DB 再マップ。
 * ContentAnnotation と鍵・アンカー列が同型なので applyPageAnnotationRemap と同じ手順を踏む
 * （collapse 済みの carry には type/doublePage/bookmark を含まないが、update データに
 * 含めなければ既存値がそのまま保持されるので引き回す必要は無い）。
 * new ページには属性なし = 何もしない。
 */
async function applyPageAttributeRemap(
  contentId: number,
  layout: RebuildLayout,
  tx: Prisma.TransactionClient
) {
  const attrs = await tx.contentPageAttribute.findMany({
    where: { contentId },
    select: { id: true, fileIndex: true, entryIndex: true, filePath: true, fileName: true }
  });
  if (attrs.length === 0) return;

  const { carries: rawCarries, deletes: rawDeletes } = remapImageMetaByLayout(attrs, layout);
  // 同一ターゲット (fileIndex, entryIndex) の重複を collapse（先頭優先）
  const { carries, deletes } = collapseDuplicateTargets(rawCarries, rawDeletes);

  if (deletes.length > 0)
    await tx.contentPageAttribute.deleteMany({ where: { id: { in: deletes } } });

  // 2段階 update でユニーク制約 (contentId, fileIndex, entryIndex) 衝突を回避
  for (let i = 0; i < carries.length; i++) {
    await tx.contentPageAttribute.update({
      where: { id: carries[i].id },
      data: { entryIndex: -(i + 1) }
    });
  }
  for (const c of carries) {
    await tx.contentPageAttribute.update({
      where: { id: c.id },
      data: {
        fileIndex: c.fileIndex,
        entryIndex: c.entryIndex,
        filePath: c.filePath,
        fileName: c.fileName
      }
    });
  }
}

/** layout に基づいてメタデータ（progress, imageMeta, pageAnnotation, pageAttribute）を再マップする。
 *
 * 画像系以外（動画・音声・小説など）: 位置（ms 等）を保つリマップ（fileIndex シフト・削除ファイル除去）。
 * 画像系・形式不明: 従来のページ指向リマップ（imageMeta/pageAnnotation/pageAttribute/bookmark/progress）。
 * Phase 1: $transaction で DB 再マップを原子化（失敗時は全テーブルロールバック）。
 * Phase 2: 新規ページの pHash 計算は tx コミット後に実行（低速 I/O を tx 外に出す）。
 */
export async function applyMetaRemap(
  contentId: number,
  layout: RebuildLayout,
  savedPath: string,
  db: PrismaClient,
  contentTypeId?: string
): Promise<void> {
  if (contentTypeId !== undefined && !isImageContentType(contentTypeId)) {
    await db.$transaction(async (tx) => {
      await applyVideoMomentsRemap(contentId, layout, tx);
    });
    return;
  }
  await db.$transaction(async (tx) => {
    await applyProgressRemap(contentId, layout, tx);
    await applyImageMetaRemapDb(contentId, layout, tx);
    await applyPageAnnotationRemap(contentId, layout, tx);
    await applyPageAttributeRemap(contentId, layout, tx);
  });
  await computeNewPageImageMetas(contentId, layout, savedPath, db);
}

async function readPageBufferOrSkip(absPath: string): Promise<Buffer | null> {
  try {
    return (await readImageFileForSharp(absPath)).buffer;
  } catch (err) {
    if (!(err instanceof RenderedImageError)) throw err;
    logger.warn('applyMetaRemap', 'Skipped a page that could not be rendered', {
      absPath,
      reason: err.reason
    });
    return null;
  }
}
