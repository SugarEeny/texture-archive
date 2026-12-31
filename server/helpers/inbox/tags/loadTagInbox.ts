import { buildCollectedThumbnailUrl } from '../../../routes/inbox/collectedDto';
import { lookupAutoSplitTagIds } from '../../autoSplitTags';
import { Prisma, type PrismaClient } from '../../prismaClient';
import type { TagInboxItem, TagSample, TagUsageResponse } from './tagInboxDtoTypes';

/**
 * 採録に出てくるが、マスタに無いタグ（`/inbox/tags`）。
 *
 * タグ名は採録の payload（JSON）の中にしか無い。専用の表へ写さず、開いたときに `json_each` で
 * 数える（架空の 3 万件で約 0.2 秒。写しを持つと、投函・削除のたびにそろえる仕組みが要る）。
 * マスタにあるかは `lookupTagIds` と同じで、タグの本名か別名に完全一致するか、登録済みのキャラと衣装に
 * 自動で分かれるもの（`キャラA(制服)`。`autoSplitTags.ts`）は、放っておいても付くので出さない。
 */

type Db = PrismaClient | Prisma.TransactionClient;

/** 採録の行 m と、その行のタグ j。壊れた JSON は `json_each` が全体を失敗させるので、空として読む */
export const COLLECTED_TAGS = Prisma.sql`
  collected_metadata m, json_each(
    CASE WHEN json_valid(m.payload) THEN m.payload ELSE '{}' END, '$.tagNames') j`;

/** そのタグ j が、タグの本名にも別名にも無い */
export const UNREGISTERED = Prisma.sql`
  NOT EXISTS (SELECT 1 FROM tags t WHERE t.title = j.value)
  AND NOT EXISTS (SELECT 1 FROM tag_aliases a WHERE a.name = j.value)`;

interface CountRow {
  name: string;
  collected_count: bigint;
  work_count: bigint;
  platform_ids: string;
  hidden: bigint;
}

export async function loadTagInbox(db: Db): Promise<TagInboxItem[]> {
  const rows = await db.$queryRaw<CountRow[]>`
    SELECT j.value AS name,
      COUNT(DISTINCT m.id) AS collected_count,
      COUNT(DISTINCT c.id) AS work_count,
      GROUP_CONCAT(DISTINCT m.platform_id) AS platform_ids,
      EXISTS (SELECT 1 FROM collected_hidden_tags h WHERE h.name = j.value) AS hidden
    FROM ${COLLECTED_TAGS}
    LEFT JOIN contents c
      ON c.platform_id = m.platform_id AND c.external_id = m.external_id AND c.deleted_at IS NULL
    WHERE ${UNREGISTERED}
    GROUP BY j.value
    ORDER BY collected_count DESC, j.value ASC`;
  const autoSplit = await lookupAutoSplitTagIds(
    rows.map((row) => row.name),
    db
  );
  const items = rows.filter((row) => !autoSplit.has(row.name));
  return items.map((row) => ({
    name: row.name,
    collectedCount: Number(row.collected_count),
    workCount: Number(row.work_count),
    platformIds: row.platform_ids
      .split(',')
      .map(Number)
      .sort((a, b) => a - b),
    hidden: Boolean(row.hidden)
  }));
}

/** そのタグ（どれか 1 つでも）を採録に持つ、登録済みの作品。ゴミ箱は除く */
export async function findWorkIdsByTagNames(db: Db, names: readonly string[]): Promise<number[]> {
  const rows = await db.$queryRaw<{ id: bigint }[]>`
    SELECT DISTINCT c.id AS id FROM ${COLLECTED_TAGS}
    JOIN contents c
      ON c.platform_id = m.platform_id AND c.external_id = m.external_id AND c.deleted_at IS NULL
    WHERE j.value IN (SELECT value FROM json_each(${JSON.stringify(names)}))`;
  return rows.map((row) => Number(row.id));
}

/** 画面が「ほかの例を見る」で 4 件ずつ送る分 */
const SAMPLE_LIMIT = 12;

async function loadSamples(db: Db, names: readonly string[]): Promise<TagSample[]> {
  const rows = await db.$queryRaw<{ id: bigint; title: string | null; has_thumbnail: bigint }[]>`
    SELECT DISTINCT m.id AS id, m.title AS title, m.thumbnail_path IS NOT NULL AS has_thumbnail
    FROM ${COLLECTED_TAGS}
    WHERE j.value IN (SELECT value FROM json_each(${JSON.stringify(names)}))
    ORDER BY has_thumbnail DESC, m.id DESC
    LIMIT ${SAMPLE_LIMIT}`;
  return rows.map((row) => {
    const id = Number(row.id);
    return {
      collectedId: id,
      title: row.title ?? '（題名なし）',
      thumbnailUrl: Number(row.has_thumbnail) ? buildCollectedThumbnailUrl(id) : null
    };
  });
}

export async function loadTagUsage(db: Db, names: readonly string[]): Promise<TagUsageResponse> {
  const workIds = await findWorkIdsByTagNames(db, names);
  return { workCount: workIds.length, samples: await loadSamples(db, names) };
}
