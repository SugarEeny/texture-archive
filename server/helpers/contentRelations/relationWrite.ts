import type { Prisma, PrismaClient } from '../prismaClient';
import { HttpError } from '../HttpError';
import { mapPrismaError } from '../prismaErrorHandler';
import { externalPairKey, toOwnedColumns, viewRelationFrom } from './relationPair';
import { relationUrlKey } from './relationUrl';
import { toRelationRole, type RelationRole } from './roles';
import type { RelationChanges } from './relationSchema';
import type { RelationInput, RelationPatch } from './types';

/**
 * 関連付けの書き込み。作品の作成 / 更新のトランザクション内からも呼べるよう tx を受け取る。
 * 入力は relationSchema.ts を通した正規化済みの値を渡すこと。
 * contentId はバリアントでもよい（本体へ解決する）。
 */
export type RelationDb = Pick<
  PrismaClient | Prisma.TransactionClient,
  'content' | 'contentRelation'
>;

const DUPLICATE_MESSAGE = 'この相手との関連付けはすでに登録されています';

const PARTNER_NOT_FOUND_MESSAGE = '指定された相手の作品が見つかりません';

const onDuplicate = (e: unknown): never => mapPrismaError(e, { duplicate: DUPLICATE_MESSAGE });

/** 本体の id。作品（か本体）が無い・ゴミ箱なら null */
async function findMainId(db: RelationDb, contentId: number): Promise<number | null> {
  const row = await db.content.findUnique({
    where: { id: contentId },
    select: {
      id: true,
      deletedAt: true,
      parentContent: { select: { id: true, deletedAt: true } }
    }
  });
  if (!row || row.deletedAt) return null;
  const main = row.parentContent ?? row;
  return main.deletedAt ? null : main.id;
}

async function requireSelfId(db: RelationDb, contentId: number): Promise<number> {
  const selfId = await findMainId(db, contentId);
  if (selfId === null) throw new HttpError(404, 'Content not found');
  return selfId;
}

async function requirePartnerId(db: RelationDb, selfId: number, partner: number): Promise<number> {
  const partnerId = await findMainId(db, partner);
  if (partnerId === null) throw new HttpError(400, PARTNER_NOT_FOUND_MESSAGE);
  if (partnerId === selfId) throw new HttpError(400, '同じ作品どうしは関連付けできません');
  return partnerId;
}

/** relationId がこの作品（本体）のものでなければ 404 */
async function requireRelation(db: RelationDb, selfId: number, relationId: number) {
  const row = await db.contentRelation.findFirst({
    where: { id: relationId, OR: [{ contentId: selfId }, { partnerContentId: selfId }] }
  });
  if (!row) throw new HttpError(404, 'Relation not found');
  return row;
}

/** URL は正規化済みなので、鍵が作れないのは入力を通していない時だけ */
function externalKey(selfId: number, url: string): string {
  const urlKey = relationUrlKey(url);
  if (!urlKey) throw new HttpError(400, 'URL は http(s) の形式で入力してください');
  return externalPairKey(selfId, urlKey);
}

export async function addRelation(
  db: RelationDb,
  contentId: number,
  input: RelationInput
): Promise<void> {
  const selfId = await requireSelfId(db, contentId);
  const columns =
    'partnerContentId' in input && input.partnerContentId !== undefined
      ? toOwnedColumns(
          selfId,
          await requirePartnerId(db, selfId, input.partnerContentId),
          input.role
        )
      : externalColumns(selfId, input as Extract<RelationInput, { externalUrl: string }>);
  await db.contentRelation
    .create({ data: { ...columns, note: input.note ?? null } })
    .catch(onDuplicate);
}

function externalColumns(
  selfId: number,
  input: { role: RelationRole; externalTitle: string; externalUrl: string }
) {
  return {
    contentId: selfId,
    role: input.role,
    externalTitle: input.externalTitle,
    externalUrl: input.externalUrl,
    pairKey: externalKey(selfId, input.externalUrl)
  };
}

type RelationRow = Awaited<ReturnType<typeof requireRelation>>;

/** 変更後の列。role を変える・相手を置き換えると、保存の向きごと組み直す */
async function patchColumns(
  db: RelationDb,
  selfId: number,
  row: RelationRow,
  patch: RelationPatch
): Promise<Prisma.ContentRelationUncheckedUpdateInput> {
  const view = viewRelationFrom({ ...row, role: toRelationRole(row.role) }, selfId);
  const role = patch.role ?? view.role;

  if (view.partnerId !== null) {
    const { partnerContentId, externalTitle, externalUrl } = patch;
    if ([partnerContentId, externalTitle, externalUrl].some((v) => v !== undefined)) {
      throw new HttpError(400, '登録済みの作品との関連付けは、相手を変更できません');
    }
    return patch.role ? toOwnedColumns(selfId, view.partnerId, role) : {};
  }

  if (patch.partnerContentId !== undefined) {
    const partnerId = await requirePartnerId(db, selfId, patch.partnerContentId);
    return { ...toOwnedColumns(selfId, partnerId, role), externalTitle: null, externalUrl: null };
  }
  return {
    role,
    externalTitle: patch.externalTitle,
    externalUrl: patch.externalUrl,
    pairKey: patch.externalUrl ? externalKey(selfId, patch.externalUrl) : undefined
  };
}

export async function updateRelation(
  db: RelationDb,
  contentId: number,
  relationId: number,
  patch: RelationPatch
): Promise<void> {
  const selfId = await requireSelfId(db, contentId);
  const row = await requireRelation(db, selfId, relationId);
  const columns = await patchColumns(db, selfId, row, patch);
  await db.contentRelation
    // note が undefined（指定なし）なら列は変わらない
    .update({ where: { id: row.id }, data: { ...columns, note: patch.note } })
    .catch(onDuplicate);
}

/**
 * 作成画面からまとめて渡される相手を、作品を作る前に確かめる（不備で作品やマスタを残さないため）。
 * 相手が無い・ゴミ箱、同じ相手（本体に寄せた後・URL の照合キー）が 2 回なら 400。
 */
export async function assertRelationsInsertable(
  db: RelationDb,
  inputs: RelationInput[]
): Promise<void> {
  const seen = new Set<string>();
  for (const input of inputs) {
    let key: string;
    if ('partnerContentId' in input && input.partnerContentId !== undefined) {
      const main = await findMainId(db, input.partnerContentId);
      if (main === null) throw new HttpError(400, PARTNER_NOT_FOUND_MESSAGE);
      key = `c:${main}`;
    } else {
      key = `u:${relationUrlKey((input as { externalUrl: string }).externalUrl)}`;
    }
    if (seen.has(key)) throw new HttpError(400, '同じ相手が 2 回指定されています');
    seen.add(key);
  }
}

/** 編集画面の差分を適用する。外した相手を同じ保存で付け直せるよう、削除 → 変更 → 追加の順 */
export async function applyRelationChanges(
  db: RelationDb,
  contentId: number,
  changes: RelationChanges
): Promise<void> {
  for (const relationId of changes.remove ?? []) await removeRelation(db, contentId, relationId);
  for (const { id, ...patch } of changes.update ?? []) {
    await updateRelation(db, contentId, id, patch);
  }
  for (const input of changes.add ?? []) await addRelation(db, contentId, input);
}

export async function removeRelation(
  db: RelationDb,
  contentId: number,
  relationId: number
): Promise<void> {
  const selfId = await requireSelfId(db, contentId);
  const row = await requireRelation(db, selfId, relationId);
  await db.contentRelation.delete({ where: { id: row.id } });
}
