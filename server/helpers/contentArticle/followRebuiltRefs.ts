import path from 'path';
import type { PrismaClient } from '../prismaClient';
import { logger } from '../logger';
import { listCbzImageNames } from '../cbzReader';
import { shouldAutoArchive } from '../finalizeUtils';
import { isImageContentType } from '../finalizeValidation';
import { createLayoutMatcher } from '../remapByLayout';
import type { RebuildLayout } from '../slotRebuild';
import { toAbsoluteContentPath } from '../storage';
import { countRebuildCandidateSources, listRebuildCandidateSources } from './articleBodySources';
import { rewriteMarkdownDestinations } from './markdownDestinations';
import { formatRemovedRef } from './removedRefs';

/**
 * 作品の作り直し（keep リビルド）で番号が動いたとき、記事本文の既存の参照
 * （`ta:page/N` ・ `ta:file/N` ・ `ta:content/<id>/page|file/N`）を追従させる。
 * しおり・進捗が `createLayoutMatcher` で追従するのと同じ仕組み（写さず再利用する）。
 *
 * - 消えたページ / ファイルは別の画像を指さないよう `ta:removed/…`（removedRefs.ts）へ
 * - 書き込みは読んだ時の本文との条件付き更新（人の編集を上書きしない）
 * - 保存前の参照（`ta:pending/…`）は対象外。finalize が作り直し後の状態から引くので、
 *   呼ぶ順序は「番号の追従 → pending の解決」
 * - 番号の写しは 1 回の作り直しにつき 1 回だけ（同じ写しをもう一度かけるとずれる）
 */

/** 旧番号 → 新番号（null = 消えた）。変わらないものは入れない */
export interface RefRemap {
  pages: ReadonlyMap<number, number | null>;
  files: ReadonlyMap<number, number | null>;
}

const TA_SHORT = /^ta:(page|file)\/(\d+)$/;
const TA_CONTENT = /^ta:content\/(\d+)\/(page|file)\/(\d+)$/;

/**
 * 本文の宛先の参照を写しに従って書き換える（純関数）。
 * `includeShort` = 記事がその作品自身のもの（短い形 `ta:page/N` がその作品を指す）。
 * `ta:content/<contentId>/…` は常に対象
 */
export function rewriteRebuiltRefs(
  markdown: string,
  remap: RefRemap,
  scope: { contentId: number; includeShort: boolean }
): string {
  return rewriteMarkdownDestinations(markdown, (dest) => {
    let kind: string;
    let n: number;
    let build: (value: number) => string;
    const short = scope.includeShort ? TA_SHORT.exec(dest) : null;
    if (short) {
      kind = short[1];
      n = Number(short[2]);
      build = (v) => `ta:${kind}/${v}`;
    } else {
      const m = TA_CONTENT.exec(dest);
      if (!m || Number(m[1]) !== scope.contentId) return null;
      kind = m[2];
      n = Number(m[3]);
      build = (v) => `ta:content/${scope.contentId}/${kind}/${v}`;
    }
    const table = kind === 'page' ? remap.pages : remap.files;
    if (!table.has(n)) return null;
    const next = table.get(n);
    return next === null || next === undefined ? formatRemovedRef(dest) : build(next);
  });
}

/** 作り直しの前の状態（番号を写すのに要る） */
export interface RebuildSnapshot {
  contentId: number;
  mode: 'archive' | 'files';
  contentTypeId: string;
  files: { fileIndex: number; fileName: string | null }[];
  /** archive: 旧 cbz の画像 entry のベースネーム（ページ順） */
  cbzNames: string[];
  /** archive: 旧 cbz の ContentFile 名 */
  cbzFileName: string;
}

/**
 * 作り直しの**前**に呼ぶ。追従する記事が無い・番号が動かない形式なら null（何もしない）。
 * mode の判定は `applyKeepRebuild` と同じ（manga/cg の cbz / image・video の独立ファイル）
 */
export async function snapshotBeforeRebuild(
  db: PrismaClient,
  dataDir: string,
  contentId: number,
  slotContentTypeId: string | undefined,
  oldContentRelPath: string | null
): Promise<RebuildSnapshot | null> {
  try {
    const type = slotContentTypeId ?? '';
    const isArchive = shouldAutoArchive(slotContentTypeId);
    const isFiles = isImageContentType(slotContentTypeId) || type === 'video';
    if (!isArchive && !isFiles) return null;
    if ((await countRebuildCandidateSources(db, contentId)) === 0) return null;
    const files = await db.contentFile.findMany({
      where: { contentId },
      select: { fileIndex: true, fileName: true }
    });
    if (isArchive) {
      if (files.length === 0 || !oldContentRelPath) return null;
      const cbzFileName =
        files.find((f) => f.fileName?.endsWith('.cbz'))?.fileName ?? 'content.cbz';
      const cbzNames = await listCbzImageNames(
        path.join(toAbsoluteContentPath(dataDir, oldContentRelPath), cbzFileName)
      );
      const anchor = files.find((f) => f.fileIndex === 0)?.fileName ?? cbzFileName;
      return {
        contentId,
        mode: 'archive',
        contentTypeId: type,
        files,
        cbzNames,
        cbzFileName: anchor
      };
    }
    return { contentId, mode: 'files', contentTypeId: type, files, cbzNames: [], cbzFileName: '' };
  } catch (err) {
    logger.warn(
      'finalize',
      'Failed to read the pre-rebuild state needed to update article references',
      {
        contentId,
        err
      }
    );
    return null;
  }
}

/** 作り直しの結果（layout）から、旧番号 → 新番号の写しを作る */
export function buildRefRemap(snapshot: RebuildSnapshot, layout: RebuildLayout): RefRemap {
  const pages = new Map<number, number | null>();
  const files = new Map<number, number | null>();
  const matcher = createLayoutMatcher(layout);

  if (snapshot.mode === 'archive') {
    // layout が空のとき cbz は書き換わらない
    if (layout.length === 0) return { pages, files };
    snapshot.cbzNames.forEach((name, i) => {
      const next = matcher.find(snapshot.cbzFileName, name)?.pageNumber ?? null;
      if (next !== i + 1 && !pages.has(i + 1)) pages.set(i + 1, next);
    });
    return { pages, files };
  }

  const sorted = [...snapshot.files].sort((a, b) => a.fileIndex - b.fileIndex);
  sorted.forEach((f, i) => {
    const entry = f.fileName === null ? undefined : matcher.find(f.fileName, null);
    if (snapshot.contentTypeId === 'video') {
      const next = entry?.fileIndex ?? null;
      if (next !== f.fileIndex) files.set(f.fileIndex, next);
    } else {
      const next = entry?.pageNumber ?? null;
      if (next !== i + 1) pages.set(i + 1, next);
    }
  });
  return { pages, files };
}

/** 作り直しの**後**に呼ぶ。書き換えた記事の数を返す。例外は握りつぶさず投げる（呼び出し側で warn） */
export async function followRebuiltRefs(
  db: PrismaClient,
  dataDir: string,
  snapshot: RebuildSnapshot,
  layout: RebuildLayout
): Promise<number> {
  const remap = buildRefRemap(snapshot, layout);
  if (remap.pages.size === 0 && remap.files.size === 0) return 0;
  const { contentId } = snapshot;
  const articles = await listRebuildCandidateSources(db, dataDir, contentId);
  let changed = 0;
  for (const article of articles) {
    const includeShort = article.shortRefContentId === contentId;
    const written = await article.update((body) =>
      rewriteRebuiltRefs(body, remap, { contentId, includeShort })
    );
    if (written) changed += 1;
  }
  return changed;
}

/** finalize から呼ぶ入口: 失敗は warn のみ（finalize は成功のまま） */
export async function followRebuiltRefsSafely(
  db: PrismaClient,
  dataDir: string,
  snapshot: RebuildSnapshot | null,
  layout: RebuildLayout
): Promise<void> {
  if (snapshot === null) return;
  try {
    await followRebuiltRefs(db, dataDir, snapshot, layout);
  } catch (err) {
    logger.warn('finalize', 'Failed to update article reference numbers after rebuild', {
      contentId: snapshot.contentId,
      err
    });
  }
}
