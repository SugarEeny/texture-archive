import { Prisma, type PrismaClient } from '../prismaClient';
import {
  COLLECTED_SELECT,
  CONTENT_SELECT,
  type ApplyFilter,
  type ApplyOptions,
  type PlannedRow
} from './applyPlanTypes';
import { planRow, resolveRow } from './planRow';
import { loadProvisionalValues, resolveProvisional } from './provisionalValues';

// 一括反映の材料を DB から引き、行ごとの計画（planRow.ts）へ渡す。**何も書かない。**

function buildWhere(filter: ApplyFilter): Prisma.CollectedMetadataWhereInput {
  const where: Prisma.CollectedMetadataWhereInput = {};
  if (filter.platform) where.platform = { name: filter.platform.normalize('NFC') };
  if (filter.unimportedPurchaseOnly) {
    where.price = { not: null };
    where.priceRecordId = null;
  }
  return where;
}

/**
 * 反映できる採録の id を順に返す。**鍵一致の作品がある行だけ**で、ゴミ箱の作品は除く。
 *
 * 採録と作品の間にリレーションが無い（突き合わせは `(platformId, externalId)` の値同士）ので、
 * SQL では結合できない。作品側の鍵を集合にしてメモリで交差させる —— 鍵は id と2列だけなので
 * 数万行でも軽く、生 SQL を持ち込むより読める。
 */
export async function loadApplyTargetIds(db: PrismaClient, filter: ApplyFilter): Promise<number[]> {
  const [collected, contents] = await Promise.all([
    db.collectedMetadata.findMany({
      where: buildWhere(filter),
      select: { id: true, platformId: true, externalId: true },
      orderBy: { id: 'asc' }
    }),
    db.content.findMany({
      // ゴミ箱の作品は対象外。鍵の両方が入っている作品だけが突き合わせ相手になる
      where: { deletedAt: null, platformId: { not: null }, externalId: { not: null } },
      select: { platformId: true, externalId: true }
    })
  ]);
  // 区切りは値へ絶対に現れない NUL（linkedContents.ts の contentKey と同じ理由）
  const keys = new Set(contents.map((c) => `${c.platformId}\0${c.externalId}`));
  return collected.filter((c) => keys.has(`${c.platformId}\0${c.externalId}`)).map((c) => c.id);
}

export interface BuildApplyPlanParams {
  /** 対象の採録 id。`loadApplyTargetIds` の結果をページで切って渡す */
  ids: readonly number[];
  options: ApplyOptions;
}

/**
 * 指定した採録の計画をまとめて組み立てる。**何も書かない。**
 *
 * 材料（採録・作品・マスタ）は**まとめて引く**。1 行ずつ引くと数千件で N+1 になる
 * （`resolveCollectedPayload` だけは行ごとにマスタを引くので、そこは残る）。
 */
export async function buildApplyPlan(
  db: PrismaClient,
  { ids, options }: BuildApplyPlanParams
): Promise<PlannedRow[]> {
  if (ids.length === 0) return [];

  const [rows, knownTags, creatorTypes] = await Promise.all([
    db.collectedMetadata.findMany({
      where: { id: { in: [...ids] } },
      select: COLLECTED_SELECT,
      orderBy: { id: 'asc' }
    }),
    db.tag.findMany({ select: { id: true, title: true } }),
    db.creatorType.findMany({ select: { id: true } })
  ]);
  // **鍵の組を OR で並べない。** 行の数だけ条件の式が深くなり、約 1,000 行で SQLite の
  // 式の深さの上限に当たって実行時に落ちる。2 つの IN で superset を引き、
  // 完全一致だけ採る（`linkedContents.ts` の findLinkedContents と同じ手）
  const contents = await db.content.findMany({
    where: {
      deletedAt: null,
      platformId: { in: [...new Set(rows.map((r) => r.platformId))] },
      externalId: { in: [...new Set(rows.map((r) => r.externalId))] }
    },
    select: CONTENT_SELECT
  });
  const wanted = new Set(rows.map((r) => `${r.platformId}\0${r.externalId}`));
  const byKey = new Map(
    contents
      .filter((c) => wanted.has(`${c.platformId}\0${c.externalId}`))
      .map((c) => [`${c.platformId}\0${c.externalId}`, c])
  );
  const provisionalById = await loadProvisionalValues(
    db,
    [...byKey.values()].map((c) => c.id)
  );
  const masters = {
    knownTags: knownTags.map((t) => ({ id: t.id, name: t.title })),
    creatorTypeIds: creatorTypes.map((t) => t.id)
  };

  const planned: PlannedRow[] = [];
  for (const row of rows) {
    const content = byKey.get(`${row.platformId}\0${row.externalId}`);
    // 鍵一致の作品が無い / ゴミ箱に入った（対象を選んでから消された）行は黙って落とす
    if (!content) continue;
    const resolved = await resolveRow(db, row, content);
    if (!resolved) {
      planned.push({
        plan: {
          collectedId: row.id,
          contentId: content.id,
          collectedTitle: row.externalId,
          contentTitle: content.title,
          changes: [],
          notes: [],
          skipped: '採録の内容を読み取れません'
        },
        write: {
          contentId: content.id,
          collectedId: row.id,
          update: null,
          paid: null,
          list: null,
          description: null,
          thumbnailPath: null,
          linkPurchase: false
        }
      });
      continue;
    }
    const stored = provisionalById.get(content.id);
    const provisional = await resolveProvisional(db, content, stored, resolved);
    planned.push(planRow(row, content, resolved, masters, options, provisional));
  }
  return planned;
}
