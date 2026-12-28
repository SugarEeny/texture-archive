/**
 * 蔵書側の集計に要る行をまとめて読み、キャッシュに載せる。
 *
 * 集計そのものは `aggregateLibrary.ts`（DB に触らない純粋関数）。本モジュールは
 * storage の `usage/cache.ts` と同じ分担で、**視聴制限を掛ける前の行だけ**をキャッシュし、
 * 制限の適用（`visibleIds` の構築）はリクエストごとに行う。
 *
 * `ContentFile.fileSize` は BigInt で返るため、**読んだ直後に `Number()` で正規化**する
 * （`res.json` は BigInt を直列化できず 500 になり、`0 + bigint` は TypeError になる）。
 */
import type { PrismaClient } from '../prismaClient';
import { isContentVisible, isUnrestricted, type AccessScope } from '../contentScope';
import {
  aggregateLibrary,
  type AggregateLibraryResult,
  type LibraryContentRow,
  type LibraryFileRow
} from './aggregateLibrary';
import type { StatDayOptions } from './dayBoundary';
import { buildStatsCacheKey, getCachedStat } from './statsCache';
import type { StatsSnapshotRequest } from './loadSessionStats';

/** 作品 1 件ぶんのファイル集計。ランキング（容量 / 長さ）とゴミ箱明細で使う */
export interface LibraryFileStat {
  bytes: number;
  /** ページ数 / ミリ秒 / 文字数。単位は contentTypeId が決める */
  length: number;
  fileCount: number;
}

/** 取得形態の内訳（本体かつ未削除の作品数） */
export interface LibraryAcquisition {
  purchase: number;
  subscription: number;
  socialMedia: number;
  /** どの形態にも紐づいていない作品 */
  none: number;
}

export type LibrarySnapshotRow = LibraryContentRow & { maturityRatingId: string | null };

export interface LibrarySnapshot {
  /** 論理削除済みも含む全作品。視聴制限は掛けていない */
  rows: LibrarySnapshotRow[];
  files: LibraryFileRow[];
  fileStats: Map<number, LibraryFileStat>;
  tagAssignments: { contentId: number; tagId: number }[];
  contentTypes: { id: string; name: string }[];
  series: { id: number; title: string }[];
  /** adult は全ユーザー共有のキャッシュに載せる素の値。見せる / 伏せるはリクエストごとに呼び出し側が決める */
  tags: { id: number; title: string; adult: boolean }[];
  acquisition: LibraryAcquisition;
}

/**
 * 蔵書は期間にも scope にも依存しない（「今いくら持っているか」なので）。
 * キーを固定にして全ユーザー・全期間で 1 本のキャッシュを共有する。
 */
export function loadLibrarySnapshot(
  db: PrismaClient,
  req: Pick<StatsSnapshotRequest, 'force'>
): Promise<LibrarySnapshot> {
  return getCachedStat(buildStatsCacheKey('library', []), () => scanLibrary(db), {
    force: req.force
  });
}

async function scanLibrary(db: PrismaClient): Promise<LibrarySnapshot> {
  // 互いに依存しないので並列で引く
  const [rows, rawFiles, tagAssignments, contentTypes, series, tags, purchases, subs, socials] =
    await Promise.all([
      db.content.findMany({
        select: {
          id: true,
          title: true,
          contentTypeId: true,
          parentContentId: true,
          deletedAt: true,
          createdAt: true,
          thumbnailPath: true,
          score: true,
          seriesId: true,
          volNumber: true,
          maturityRatingId: true
        }
      }),
      db.contentFile.findMany({ select: { contentId: true, length: true, fileSize: true } }),
      db.contentTagAssignment.findMany({ select: { contentId: true, tagId: true } }),
      db.contentType.findMany({ select: { id: true, name: true } }),
      db.series.findMany({ select: { id: true, title: true } }),
      db.tag.findMany({ select: { id: true, title: true, adult: true } }),
      db.contentPurchase.findMany({ select: { contentId: true } }),
      db.contentSubscription.findMany({ select: { contentId: true } }),
      db.contentSocialMedia.findMany({ select: { contentId: true } })
    ]);

  // BigInt はここで number へ落とし、集計層より奥へ入れない
  const files: LibraryFileRow[] = rawFiles.map((f) => ({
    contentId: f.contentId,
    length: f.length,
    bytes: f.fileSize === null ? 0 : Number(f.fileSize)
  }));

  return {
    rows,
    files,
    fileStats: foldFileStats(files),
    tagAssignments,
    contentTypes,
    series,
    tags,
    acquisition: countAcquisition(rows, purchases, subs, socials)
  };
}

function foldFileStats(files: LibraryFileRow[]): Map<number, LibraryFileStat> {
  const acc = new Map<number, LibraryFileStat>();
  for (const f of files) {
    let cur = acc.get(f.contentId);
    if (!cur) {
      cur = { bytes: 0, length: 0, fileCount: 0 };
      acc.set(f.contentId, cur);
    }
    cur.bytes += f.bytes;
    cur.length += f.length ?? 0;
    cur.fileCount++;
  }
  return acc;
}

/**
 * 取得形態は本体かつ未削除の作品だけを数える（作品数の定義を `aggregateLibrary` と揃える）。
 * 3 つの拡張テーブルは 1 作品 1 行なので、集合で持って突き合わせる。
 */
function countAcquisition(
  rows: LibrarySnapshotRow[],
  purchases: { contentId: number }[],
  subs: { contentId: number }[],
  socials: { contentId: number }[]
): LibraryAcquisition {
  const purchaseIds = new Set(purchases.map((r) => r.contentId));
  const subIds = new Set(subs.map((r) => r.contentId));
  const socialIds = new Set(socials.map((r) => r.contentId));
  const acc: LibraryAcquisition = { purchase: 0, subscription: 0, socialMedia: 0, none: 0 };
  for (const row of rows) {
    if (row.deletedAt !== null || row.parentContentId !== null) continue;
    if (purchaseIds.has(row.id)) acc.purchase++;
    else if (subIds.has(row.id)) acc.subscription++;
    else if (socialIds.has(row.id)) acc.socialMedia++;
    else acc.none++;
  }
  return acc;
}

/** 視聴制限で見える作品の id 集合。制限なしのユーザーは null（絞らない） */
export function visibleContentIds(
  rows: readonly LibrarySnapshotRow[],
  scope: AccessScope
): Set<number> | null {
  if (isUnrestricted(scope)) return null;
  const ids = new Set<number>();
  for (const row of rows) {
    if (isContentVisible(scope, row.maturityRatingId)) ids.add(row.id);
  }
  return ids;
}

/** スナップショットへ視聴制限を当てて集計する。**リクエストごとに呼ぶ**（結果は共有しない） */
export function aggregateLibrarySnapshot(
  snapshot: LibrarySnapshot,
  scope: AccessScope,
  dayOptions: StatDayOptions
): AggregateLibraryResult {
  return aggregateLibrary({
    rows: snapshot.rows,
    visibleIds: visibleContentIds(snapshot.rows, scope),
    files: snapshot.files,
    tagAssignments: snapshot.tagAssignments,
    contentTypes: snapshot.contentTypes,
    series: snapshot.series,
    dayOptions
  });
}
