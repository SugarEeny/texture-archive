/**
 * プラットフォーム統合のうち「採録系の受け皿」の付け替え。
 *
 * 受け皿 5 表（CollectedMetadata / Payment / Plan / CreatorProfile / PublisherProfile）は
 * (platformId, 鍵...) が unique で、from と to に同じ鍵の行があると付け替えが壊れる。
 * 衝突した組を `planInboxCollisions`（純粋関数）に渡して捨てる行を決め、
 * dropToIds → dropFromIds を DELETE してから残りを to へ updateMany する。
 * 件数（count）も同じ計画関数を通すので、下見 = 実行になる。
 *
 * テーブル名・列名は下の定数（固定文字列）だけで、ユーザー入力は SQL に入らない。
 */
import { planInboxCollisions, type InboxCollisionPair } from '../platformCollisions';
import type { EntityMergeDb } from './index';

interface InboxTable {
  table: string;
  /** platform_id 以外の unique 鍵の列（snake_case） */
  keyColumns: string[];
  /**
   * 「人の印がある行か」を返す SQL 式。alias は行のテーブル別名。
   * 印の定義は下の METADATA_MARKED / NOT_NULL を参照
   */
  markedSql: (alias: string) => string;
}

/**
 * 人の印 = 人の操作でしか立たない列。拡張の投函・自動の反映だけでは立たないものに限る。
 * - metadata: 価格記録になった / 取り込み済みの束がある / 取り込んだ記事から参照されている
 * - payments: 契約に取り込んだ / 「取り込まない」と決めた
 * - plans: SubscriptionPlan に結んだ
 * - profiles: 反映先のクリエイター / パブリッシャーが決まっている
 * 未取り込みの束（pending / complete）は拡張が送り直せるので印にしない
 */
const METADATA_MARKED = (a: string): string =>
  `(${a}.price_record_id IS NOT NULL
    OR EXISTS (SELECT 1 FROM collected_file_sets s WHERE s.collected_id = ${a}.id AND s.imported_at IS NOT NULL)
    OR EXISTS (SELECT 1 FROM contents ar WHERE ar.article_collected_id = ${a}.id))`;
const NOT_NULL =
  (...columns: string[]) =>
  (a: string): string =>
    `(${columns.map((c) => `${a}.${c} IS NOT NULL`).join(' OR ')})`;

export const INBOX_TABLES: readonly InboxTable[] = [
  { table: 'collected_metadata', keyColumns: ['external_id'], markedSql: METADATA_MARKED },
  {
    table: 'collected_payments',
    keyColumns: ['payment_id'],
    markedSql: NOT_NULL('contract_id', 'skipped_at')
  },
  {
    table: 'collected_plans',
    keyColumns: ['creator_external_id', 'plan_external_id'],
    markedSql: NOT_NULL('plan_id')
  },
  {
    table: 'collected_creator_profiles',
    keyColumns: ['creator_external_id'],
    markedSql: NOT_NULL('reflected_creator_id')
  },
  {
    table: 'collected_publisher_profiles',
    keyColumns: ['publisher_external_id'],
    markedSql: NOT_NULL('reflected_publisher_id')
  }
];

interface PairRow {
  fromId: number | bigint;
  toId: number | bigint;
  fromMarked: number | bigint;
  toMarked: number | bigint;
}

async function findPairs(
  db: EntityMergeDb,
  t: InboxTable,
  fromId: number,
  toId: number
): Promise<InboxCollisionPair[]> {
  const on = t.keyColumns.map((c) => `f.${c} = t.${c}`).join(' AND ');
  const rows = await db.$queryRawUnsafe<PairRow[]>(
    `SELECT f.id AS fromId, t.id AS toId, ${t.markedSql('f')} AS fromMarked, ${t.markedSql('t')} AS toMarked
     FROM ${t.table} f JOIN ${t.table} t ON t.platform_id = ? AND ${on}
     WHERE f.platform_id = ?`,
    toId,
    fromId
  );
  return rows.map((r) => ({
    fromId: Number(r.fromId),
    toId: Number(r.toId),
    fromMarked: Number(r.fromMarked) !== 0,
    toMarked: Number(r.toMarked) !== 0
  }));
}

async function countRows(db: EntityMergeDb, table: string, platformId: number): Promise<number> {
  const rows = await db.$queryRawUnsafe<Array<{ n: number | bigint }>>(
    `SELECT COUNT(*) AS n FROM ${table} WHERE platform_id = ?`,
    platformId
  );
  return Number(rows[0]?.n ?? 0);
}

/** 表ごとの「捨てる行の id」。count・実行・掃除の準備が同じ計画を共有する */
export async function planDroppedInbox(
  db: EntityMergeDb,
  fromId: number,
  toId: number
): Promise<Array<{ table: string; dropToIds: number[]; dropFromIds: number[] }>> {
  return Promise.all(
    INBOX_TABLES.map(async (t) => ({
      table: t.table,
      ...planInboxCollisions(await findPairs(db, t, fromId, toId))
    }))
  );
}

/** from 側の受け皿の行数の合計と、衝突で捨てる行数（from・to 両側）の合計 */
export async function countInbox(
  db: EntityMergeDb,
  fromId: number,
  toId: number
): Promise<{ inboxRows: number; inboxDropped: number }> {
  const perTable = await Promise.all(
    INBOX_TABLES.map(async (t) => {
      const [rows, pairs] = await Promise.all([
        countRows(db, t.table, fromId),
        findPairs(db, t, fromId, toId)
      ]);
      const plan = planInboxCollisions(pairs);
      return { rows, dropped: plan.dropToIds.length + plan.dropFromIds.length };
    })
  );
  return {
    inboxRows: perTable.reduce((sum, r) => sum + r.rows, 0),
    inboxDropped: perTable.reduce((sum, r) => sum + r.dropped, 0)
  };
}

async function deleteByIds(db: EntityMergeDb, table: string, ids: number[]): Promise<void> {
  if (ids.length === 0) return;
  // id は DB から読んだ整数のみ（Number 化済み）
  await db.$executeRawUnsafe(`DELETE FROM ${table} WHERE id IN (${ids.join(',')})`);
}

/** 衝突した行を計画どおり捨ててから、残りの from の行を to へ付け替える */
export async function moveInbox(db: EntityMergeDb, fromId: number, toId: number): Promise<void> {
  for (const t of INBOX_TABLES) {
    const plan = planInboxCollisions(await findPairs(db, t, fromId, toId));
    await deleteByIds(db, t.table, plan.dropToIds);
    await deleteByIds(db, t.table, plan.dropFromIds);
    await db.$executeRawUnsafe(
      `UPDATE ${t.table} SET platform_id = ? WHERE platform_id = ?`,
      toId,
      fromId
    );
  }
}
