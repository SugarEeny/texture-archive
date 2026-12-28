/**
 * 写像を適用したら何行動くかの下見（**書き込みは一切しない**）。
 *
 * `moved`（引き継ぎ先へ新規に増える行数）と `merged`（既に付いていて重複として捨てられる行数）を
 * **両方**返すのが要点。合計だけ見せると、統合で行数が減ったときに
 * ユーザーが「作品が消えた」と誤解する。
 */
import type { Prisma } from '../prismaClient';
import type { FoldedOp } from './remapPlan';

/** `$queryRaw` さえあれば良い（PrismaClient / トランザクションクライアントのどちらでも受ける） */
type QueryableDb = Pick<Prisma.TransactionClient, '$queryRaw'>;

export interface RemapPreviewTarget {
  toTagId: number;
  /** 新規に増える作品付与の行数 */
  moved: number;
  /** 既にこの引き継ぎ先が付いていて重複として捨てられる行数 */
  merged: number;
  annotationMoved: number;
  annotationMerged: number;
}

export interface RemapPreview {
  fromTagId: number;
  fromTitle: string;
  /** 元タグが付いている作品数 */
  assignmentCount: number;
  /** 元タグが付いているページ注釈数 */
  annotationCount: number;
  targets: RemapPreviewTarget[];
  /** 作品付与の合計（注釈は含めない） */
  totalMoved: number;
  totalMerged: number;
}

/**
 * COUNT(*) は better-sqlite3 経由で bigint として返る。
 * `res.json` は BigInt を直列化できず 500 になり、`0 + bigint` は TypeError になるため
 * **読んだ直後に number へ正規化**する。
 */
function toCount(value: unknown): number {
  return typeof value === 'bigint' ? Number(value) : Number(value ?? 0);
}

/**
 * 「元タグと同時に付いている他タグ」を1クエリで数える。
 * 引き継ぎ先の `IN` リストを組み立てないのは、N が増えるほど SQL が伸びて
 * 引き継ぎ先ごとに1クエリ投げる形へ退化するため（共起を一括で取れば必ず1回で済む）。
 */
async function countCooccurrence(
  db: QueryableDb,
  table: 'content_tag_assignment' | 'content_annotation_tags',
  fromTagId: number
): Promise<Map<number, number>> {
  const rows =
    table === 'content_tag_assignment'
      ? await db.$queryRaw<{ to_tag_id: number; n: unknown }[]>`
          SELECT b.tag_id AS to_tag_id, COUNT(*) AS n
          FROM content_tag_assignment a
          JOIN content_tag_assignment b ON b.content_id = a.content_id AND b.tag_id <> a.tag_id
          WHERE a.tag_id = ${fromTagId} GROUP BY b.tag_id`
      : await db.$queryRaw<{ to_tag_id: number; n: unknown }[]>`
          SELECT b.tag_id AS to_tag_id, COUNT(*) AS n
          FROM content_annotation_tags a
          JOIN content_annotation_tags b
            ON b.annotation_id = a.annotation_id AND b.tag_id <> a.tag_id
          WHERE a.tag_id = ${fromTagId} GROUP BY b.tag_id`;
  return new Map(rows.map((r) => [Number(r.to_tag_id), toCount(r.n)]));
}

async function countRows(
  db: QueryableDb,
  table: 'content_tag_assignment' | 'content_annotation_tags',
  fromTagId: number
): Promise<number> {
  const rows =
    table === 'content_tag_assignment'
      ? await db.$queryRaw<{ n: unknown }[]>`
          SELECT COUNT(*) AS n FROM content_tag_assignment WHERE tag_id = ${fromTagId}`
      : await db.$queryRaw<{ n: unknown }[]>`
          SELECT COUNT(*) AS n FROM content_annotation_tags WHERE tag_id = ${fromTagId}`;
  return toCount(rows[0]?.n);
}

/** 写像1件を適用したときに動く行数を集計する（実行はしない） */
export async function previewRemapOp(op: FoldedOp, db: QueryableDb): Promise<RemapPreview> {
  const [assignmentCount, annotationCount, assignmentOverlap, annotationOverlap] =
    await Promise.all([
      countRows(db, 'content_tag_assignment', op.fromTagId),
      countRows(db, 'content_annotation_tags', op.fromTagId),
      countCooccurrence(db, 'content_tag_assignment', op.fromTagId),
      countCooccurrence(db, 'content_annotation_tags', op.fromTagId)
    ]);

  let totalMoved = 0;
  let totalMerged = 0;
  const targets = op.toTagIds.map((toTagId) => {
    const merged = assignmentOverlap.get(toTagId) ?? 0;
    const annotationMerged = annotationOverlap.get(toTagId) ?? 0;
    totalMoved += assignmentCount - merged;
    totalMerged += merged;
    return {
      toTagId,
      moved: assignmentCount - merged,
      merged,
      annotationMoved: annotationCount - annotationMerged,
      annotationMerged
    };
  });

  return {
    fromTagId: op.fromTagId,
    fromTitle: op.fromTitle,
    assignmentCount,
    annotationCount,
    targets,
    totalMoved,
    totalMerged
  };
}
