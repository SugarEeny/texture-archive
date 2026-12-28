/**
 * シリーズの統合差分（`EntityMergeKindOps`）。
 *
 * 参照は Content.seriesId（onDelete: SetNull）だけ。SetNull は「親を消すと子は
 * null に落ちる」動作なので、from を削除する前に to へ付け替えないと作品が
 * 黙ってシリーズ無しになる（ゴミ箱＝deletedAt が立った作品も対象。ここでは絞り込まない）。
 *
 * UserFavoriteSeries（複合 PK: userId+seriesId）と SeriesAlias（単独 PK: name）は
 * どちらも onDelete: Cascade。`UPDATE OR IGNORE` → 残りを `DELETE` で統一する
 * （`INSERT OR IGNORE ... SELECT` は name 単独鍵の別名表だと自分自身の行と衝突して
 * 消えるだけになるため使わない。docs/lessons.md 参照）。
 *
 * アイコンは持たない。改名も Series.title が本名・別名を合わせて全体で一意なため、
 * 統合後の改名が第三者と衝突することは無い（findConflicts は何もしない）。
 */
import { toMatchKey } from '../../matchKey';
import type { EntityMergeCounts, EntityMergeSide } from '../types';
import type { EntityMergeDb, EntityMergeKindOps } from './index';

async function load(db: EntityMergeDb, id: number): Promise<EntityMergeSide | null> {
  const row = await db.series.findUnique({ where: { id }, select: { id: true, title: true } });
  if (row === null) return null;
  return { id: row.id, name: row.title, distinguishingText: null };
}

async function findConflicts(): Promise<void> {
  // Series.title は全体で一意（本名・別名を合わせて重複しない）なので、統合後の改名は
  // 必ず空いている名前への付け替えになる。409 になる余地が無い（計画 D5）
}

async function count(db: EntityMergeDb, fromId: number): Promise<EntityMergeCounts> {
  const [contents, favorites, aliases] = await Promise.all([
    db.content.count({ where: { seriesId: fromId } }),
    db.userFavoriteSeries.count({ where: { seriesId: fromId } }),
    db.seriesAlias.count({ where: { seriesId: fromId } })
  ]);
  return { contents, favorites, aliases };
}

async function moveRefs(db: EntityMergeDb, fromId: number, toId: number): Promise<void> {
  await db.content.updateMany({ where: { seriesId: fromId }, data: { seriesId: toId } });

  await db.$executeRaw`
    UPDATE OR IGNORE user_favorite_series SET series_id = ${toId} WHERE series_id = ${fromId}`;
  // 同じユーザーが両方をお気に入りにしていると UPDATE が主キー衝突して IGNORE され、
  // from を指したまま残る。付け替えられなかった重複分はそのまま捨てる
  await db.$executeRaw`DELETE FROM user_favorite_series WHERE series_id = ${fromId}`;
}

async function moveAliases(db: EntityMergeDb, fromId: number, toId: number): Promise<void> {
  await db.$executeRaw`
    UPDATE OR IGNORE series_aliases SET series_id = ${toId} WHERE series_id = ${fromId}`;
  await db.$executeRaw`DELETE FROM series_aliases WHERE series_id = ${fromId}`;
}

async function adoptIcon(): Promise<void> {
  // シリーズにアイコンは無い
}

async function deleteFrom(db: EntityMergeDb, fromId: number): Promise<void> {
  await db.series.delete({ where: { id: fromId } });
}

async function rename(db: EntityMergeDb, toId: number, finalName: string): Promise<void> {
  await db.series.update({ where: { id: toId }, data: { title: finalName } });
}

async function addAliases(
  db: EntityMergeDb,
  toId: number,
  finalName: string,
  names: string[]
): Promise<void> {
  // 正の名前と同じになった別名行を先に消す（Series では実際には起こらないが、
  // Creator と同じ形にしておく。計画 D5 ⑥）
  await db.$executeRaw`
    DELETE FROM series_aliases WHERE series_id = ${toId} AND name = ${finalName}`;
  for (const name of names) {
    await db.$executeRaw`
      INSERT OR IGNORE INTO series_aliases (name, name_key, series_id)
      VALUES (${name}, ${toMatchKey(name)}, ${toId})`;
  }
}

export const seriesMergeOps: EntityMergeKindOps = {
  load,
  findConflicts,
  count,
  moveRefs,
  moveAliases,
  adoptIcon,
  delete: deleteFrom,
  rename,
  addAliases,
  // schema.prisma で Series へ @relation(fields:...) を張っているモデル一覧（relationCoverage.test.ts）
  handledRelations: ['Content', 'SeriesAlias', 'UserFavoriteSeries']
};
