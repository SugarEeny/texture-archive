import * as fs from 'fs';
import path from 'path';
import type { PrismaClient } from '../prismaClient';
import { listCbzImageNames } from '../cbzReader';
import { isPageImageFileName } from '../renderedImage/renderedImageKinds';
import type { RebuildLayout } from '../slotRebuild';
import type { BookmarkCarryReason, BookmarkCarryResult } from './bookmarkCarryTypes';
import { applyBookmarkCarry } from './applyBookmarkCarry';
import type { FrameExtractor } from '../fingerprint/videoFingerprint';
import { videoHashMatchesFor } from './matchVideoFiles';
import { matchPagesByHash } from './imageHashMatch';
import {
  finishPlan,
  hashMatchesFor,
  keptMapOf,
  oldUnitsOf,
  planByName,
  unitKey,
  type CarryInput,
  type CarryUnit
} from './planBookmarkCarry';
import type { BookmarkCarrySnapshot } from './snapshotBookmarkCarry';

/** 新しいファイルの形。cbz = 1 冊に束ねた画像 / loose = 画像を個別に置いた作品 / file = ページを持たない（動画・音声・小説・PDF 等） */
export type CarryTarget =
  | { kind: 'cbz'; cbzPath: string }
  | { kind: 'loose'; dir: string }
  /** 編集（keep 経路）の作り直し。ページの並びは layout から取る */
  | { kind: 'layout'; layout: RebuildLayout }
  | { kind: 'file' };

interface NewImage {
  fileIndex: number;
  hash64: string;
  hash256: string;
}

const imageKey = (filePath: string | null, fileName: string | null) =>
  `${filePath ?? ''}\x00${fileName ?? ''}`;

async function newPageUnits(
  db: PrismaClient,
  contentId: number,
  target: Exclude<CarryTarget, { kind: 'file' }>
): Promise<CarryUnit[]> {
  const rows = await db.imageMeta.findMany({ where: { contentId } });
  const metas = new Map<string, NewImage>();
  for (const r of rows) {
    metas.set(imageKey(r.filePath, r.fileName), {
      fileIndex: r.fileIndex,
      hash64: r.pHash64,
      hash256: r.pHash256
    });
  }
  const pageOf = (filePath: string, fileName: string | null, page: number): CarryUnit => {
    const m = metas.get(imageKey(filePath, fileName));
    return {
      filePath,
      fileName,
      fileIndex: m?.fileIndex ?? 0,
      page,
      hash64: m?.hash64 ?? null,
      hash256: m?.hash256 ?? null
    };
  };
  if (target.kind === 'layout') {
    return target.layout.map((p) => pageOf(p.newFilePath, p.newFileName, p.pageNumber));
  }
  if (target.kind === 'cbz') {
    const cbzName = path.basename(target.cbzPath);
    const names = await listCbzImageNames(target.cbzPath);
    return names.map((n, i) => pageOf(cbzName, n, i + 1));
  }
  return fs
    .readdirSync(target.dir, { withFileTypes: true })
    .filter((e) => e.isFile() && !e.name.startsWith('.') && isPageImageFileName(e.name))
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }))
    .map((e, i) => pageOf(e.name, null, i + 1));
}

/**
 * 上げ直しの後、退避しておいたブックマークを新しいファイル・ページへ付け替える
 * （名前 → ハッシュ → 1 ファイル同士 → 削除）。ブックマークが無ければ何もせず null
 */
export async function carryBookmarksAfterReupload(params: {
  db: PrismaClient;
  contentId: number;
  snapshot: BookmarkCarrySnapshot;
  target: CarryTarget;
  selfUserId: string;
  dataDir: string;
  /** 動画のフレーム抽出（テストで差し替える） */
  extract?: FrameExtractor;
  /** keep 経路: 残したページ・ファイルの旧 → 新の対応を、名前より強い一致に使う */
  layout?: RebuildLayout;
}): Promise<BookmarkCarryResult | null> {
  const { db, contentId, snapshot, target, selfUserId, layout, dataDir, extract } = params;
  if (snapshot.bookmarks.length === 0) return null;

  const mode: CarryInput['mode'] = target.kind === 'file' ? 'file' : 'page';
  const newFiles = await db.contentFile.findMany({
    where: { contentId },
    select: { fileIndex: true, fileName: true },
    orderBy: { fileIndex: 'asc' }
  });
  const toFileUnit = (f: { fileIndex: number; fileName: string | null }): CarryUnit => ({
    filePath: f.fileName,
    fileName: null,
    fileIndex: f.fileIndex,
    page: null
  });
  const oldUnits = oldUnitsOf(snapshot, mode);
  const newUnits =
    target.kind === 'file' ? newFiles.map(toFileUnit) : await newPageUnits(db, contentId, target);

  const input: CarryInput = {
    mode,
    contentId,
    bookmarks: snapshot.bookmarks,
    oldUnits,
    newUnits,
    oldFileCount: snapshot.files.length,
    newFileCount: newFiles.length,
    keptMap: layout ? keptMapOf(mode, layout) : undefined
  };
  const byName = planByName(input);
  let hashMatches = new Map<number, CarryUnit>();
  let reasons = new Map<number, BookmarkCarryReason>();
  if (mode === 'page') {
    const keys = new Set(byName.unmatched.map((b) => unitKey(mode, b)));
    const oldUnmatched = oldUnits.filter((u) => keys.has(unitKey(mode, u)));
    const pageMatches = matchPagesByHash(oldUnmatched, byName.unclaimedNewUnits);
    ({ hashMatches, reasons } = hashMatchesFor(input, byName, pageMatches));
  } else {
    ({ hashMatches, reasons } = await videoHashMatchesFor({
      db,
      contentId,
      dataDir,
      input,
      byName,
      snapshot,
      extract
    }));
  }
  const { updates, deletes, result } = finishPlan(input, byName, hashMatches, selfUserId, reasons);
  await applyBookmarkCarry(db, updates, deletes);
  return result;
}
