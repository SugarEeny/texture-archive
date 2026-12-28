/**
 * 1つの写像（元タグ 1つ → 引き継ぎ先 N 個）を DB へ適用する。
 *
 * **SQL の順序が本質**: `TagAlias.tagId` と `TagRedirect.toTagId` は `onDelete: Cascade` なので、
 * 元タグを削除する前に必ず別名とリダイレクトの付け替えを終える。逆順にすると、
 * 過去の「旧名 → 元タグ」「消えた id → 元タグ」が黙って道連れになり連鎖が切れる。
 *
 * 付与の複製に `UPDATE ... SET tag_id` を使わないのは、N≥2（分割）で複製が要るため。
 * `INSERT OR IGNORE` は SQLite における `skipDuplicates` の代替でもある
 * （生成された Prisma クライアントの `CreateManyArgs` に `skipDuplicates` は無い）。
 *
 * 呼び出し側の前提: `validateRemapOps` → `foldRemapOps` を通した `FoldedOp` を渡すこと。
 * 畳んだ後の op は互いに独立で、**適用順に依存しない**。
 */
import { toMatchKey } from '../matchKey';
import type { Prisma } from '../prismaClient';
import { isDescendantOf, normalizeAliasName, type FoldedOp } from './remapPlan';

export interface ApplyRemapResult {
  fromTagId: number;
  /** 引き継ぎ先へ新規に増えた作品付与の行数（全引き継ぎ先の合計） */
  movedAssignments: number;
  /** 既に引き継ぎ先が付いていて重複として捨てた行数 */
  mergedAssignments: number;
  movedAnnotations: number;
  mergedAnnotations: number;
}

/** タグ id → 主たる親 id。祖先ループの判定に使うので op ごとに tx 内で読み直す */
async function loadParentMap(tx: Prisma.TransactionClient): Promise<Map<number, number | null>> {
  const rows = await tx.tag.findMany({ select: { id: true, primaryParentId: true } });
  return new Map(rows.map((r) => [r.id, r.primaryParentId]));
}

/** Step 1 / 2: 作品への付与とページ注釈への付与を引き継ぎ先へ複製し、元タグ分を落とす */
async function moveAssignments(
  op: FoldedOp,
  tx: Prisma.TransactionClient
): Promise<Pick<ApplyRemapResult, 'movedAssignments' | 'mergedAssignments'>> {
  const source = await tx.contentTagAssignment.count({ where: { tagId: op.fromTagId } });
  let moved = 0;
  // N ≤ 20 なので Prisma.join は使わず、引き継ぎ先ごとに素直に回す
  for (const toTagId of op.toTagIds) {
    moved += await tx.$executeRaw`
      INSERT OR IGNORE INTO content_tag_assignment (content_id, tag_id)
      SELECT content_id, ${toTagId} FROM content_tag_assignment WHERE tag_id = ${op.fromTagId}`;
  }
  // 全ての引き継ぎ先へ入れ終えてから元タグ分を消す（先に消すと複製元が無くなる）
  await tx.$executeRaw`DELETE FROM content_tag_assignment WHERE tag_id = ${op.fromTagId}`;
  return {
    movedAssignments: moved,
    mergedAssignments: source * op.toTagIds.length - moved
  };
}

async function moveAnnotationTags(
  op: FoldedOp,
  tx: Prisma.TransactionClient
): Promise<Pick<ApplyRemapResult, 'movedAnnotations' | 'mergedAnnotations'>> {
  const source = await tx.contentAnnotationTag.count({ where: { tagId: op.fromTagId } });
  let moved = 0;
  for (const toTagId of op.toTagIds) {
    moved += await tx.$executeRaw`
      INSERT OR IGNORE INTO content_annotation_tags (annotation_id, tag_id)
      SELECT annotation_id, ${toTagId} FROM content_annotation_tags WHERE tag_id = ${op.fromTagId}`;
  }
  await tx.$executeRaw`DELETE FROM content_annotation_tags WHERE tag_id = ${op.fromTagId}`;
  return {
    movedAnnotations: moved,
    mergedAnnotations: source * op.toTagIds.length - moved
  };
}

/** Step 3: 階層（主たる親子 / tag_relations）を主たる引き継ぎ先へ引き継ぐ。カテゴリは引き継がない */
async function moveHierarchy(op: FoldedOp, tx: Prisma.TransactionClient): Promise<void> {
  const from = op.fromTagId;
  const primary = op.primaryToTagId;
  const fromRow = await tx.tag.findUnique({
    where: { id: from },
    select: { primaryParentId: true }
  });
  const childCount = await tx.tag.count({ where: { primaryParentId: from } });

  // 主たる親子を触る必要があるときだけ全タグの親を読む（無関係な写像で毎回スキャンしない）
  if (childCount > 0 || fromRow?.primaryParentId != null) {
    const parentMap = await loadParentMap(tx);

    // 3a. 元タグの子を主たる引き継ぎ先へ。引き継ぎ先が元タグの子孫だと親子が輪になるのでスキップ
    if (!isDescendantOf(primary, from, parentMap)) {
      // OR IGNORE が @@unique([title, primary_parent_id]) 衝突を吸収する。
      // 移せなかった子は元タグ削除時の SetNull でトップレベルへ落ちる
      await tx.$executeRaw`
        UPDATE OR IGNORE tags SET primary_parent_id = ${primary}
        WHERE primary_parent_id = ${from} AND id <> ${primary}`;
    }

    // 3b. 元タグの親を引き継ぎ先へ。**引き継ぎ先が親を持っていないときだけ**（既存階層は壊さない）
    const fromParent = fromRow?.primaryParentId ?? null;
    const primaryParent = parentMap.get(primary) ?? null;
    const wouldLoop = fromParent !== null && isDescendantOf(fromParent, primary, parentMap);
    if (fromParent !== null && primaryParent === null && fromParent !== primary && !wouldLoop) {
      await tx.$executeRaw`
        UPDATE OR IGNORE tags SET primary_parent_id = ${fromParent} WHERE id = ${primary}`;
    }
  }

  // 3c. tag_relations の引き継ぎ。`<> primary` は自己ループ (P,P) を防ぐ
  await tx.$executeRaw`
    INSERT OR IGNORE INTO tag_relations (parent_id, child_id)
    SELECT parent_id, ${primary} FROM tag_relations
    WHERE child_id = ${from} AND parent_id <> ${primary}`;
  await tx.$executeRaw`
    INSERT OR IGNORE INTO tag_relations (parent_id, child_id)
    SELECT ${primary}, child_id FROM tag_relations
    WHERE parent_id = ${from} AND child_id <> ${primary}`;
}

/** Step 4: 別名。**元タグ削除より前に終えること**（TagAlias.tagId は Cascade） */
async function moveAliases(op: FoldedOp, tx: Prisma.TransactionClient): Promise<void> {
  // 4a/4b/4c の INSERT は生 SQL で $extends を通らないため、name_key は JS で toMatchKey して書く
  const inherited = await tx.$queryRaw<{ name: string }[]>`
    SELECT name FROM tag_aliases WHERE tag_id = ${op.fromTagId}`;
  for (const toTagId of op.toTagIds) {
    // 4a. これが「連鎖を登録時に畳む」の DB 側の実体。過去の「旧名 → 元タグ」が
    // 「旧名 → 引き継ぎ先」になるので、解決時に多段で辿る必要が無くなる。
    // UPDATE にできないのは @@id([name, tag_id]) 衝突を吸収できないため
    for (const { name } of inherited) {
      await tx.$executeRaw`
        INSERT OR IGNORE INTO tag_aliases (name, name_key, tag_id)
        VALUES (${name}, ${toMatchKey(name)}, ${toTagId})`;
    }
  }
  await tx.$executeRaw`DELETE FROM tag_aliases WHERE tag_id = ${op.fromTagId}`;

  const names: string[] = [];
  // 4b. 元タグ名を別名として残す
  if (op.keepAlias) {
    const title = normalizeAliasName(op.fromTitle);
    if (title) names.push(title);
  }
  // 4c. 明示指定された別名
  for (const raw of op.extraAliases) {
    const name = normalizeAliasName(raw);
    if (name) names.push(name);
  }
  for (const toTagId of op.toTagIds) {
    for (const name of names) {
      await tx.$executeRaw`
        INSERT OR IGNORE INTO tag_aliases (name, name_key, tag_id)
        VALUES (${name}, ${toMatchKey(name)}, ${toTagId})`;
    }
  }
}

/** Step 5: リダイレクト。**元タグ削除より前に終えること**（TagRedirect.toTagId は Cascade） */
async function moveRedirects(op: FoldedOp, tx: Prisma.TransactionClient): Promise<void> {
  for (const toTagId of op.toTagIds) {
    // 5a. 元タグを引き継ぎ先にしていた過去の行を付け替える（保存済みフィルタ条件の連鎖を保つ）
    await tx.$executeRaw`
      INSERT OR IGNORE INTO tag_redirects (from_tag_id, from_title, to_tag_id)
      SELECT from_tag_id, from_title, ${toTagId} FROM tag_redirects WHERE to_tag_id = ${op.fromTagId}`;
  }
  await tx.$executeRaw`DELETE FROM tag_redirects WHERE to_tag_id = ${op.fromTagId}`;

  // 5b. 元タグ id → 各引き継ぎ先
  for (const toTagId of op.toTagIds) {
    await tx.$executeRaw`
      INSERT OR IGNORE INTO tag_redirects (from_tag_id, from_title, to_tag_id)
      VALUES (${op.fromTagId}, ${op.fromTitle}, ${toTagId})`;
  }
}

/**
 * 写像1件を適用する。呼び出し側が `$transaction` を張ること
 * （バッチ全体を1トランザクションにまとめ、途中で失敗しても半端な状態を残さないため）。
 */
export async function applyRemapOp(
  op: FoldedOp,
  tx: Prisma.TransactionClient
): Promise<ApplyRemapResult> {
  const assignments = await moveAssignments(op, tx);
  const annotations = await moveAnnotationTags(op, tx);
  await moveHierarchy(op, tx);
  await moveAliases(op, tx);
  await moveRedirects(op, tx);
  await tx.$executeRaw`DELETE FROM tags WHERE id = ${op.fromTagId}`;
  return { fromTagId: op.fromTagId, ...assignments, ...annotations };
}

/**
 * バッチ後の後始末（1バッチ1回）。
 * 5a の付け替えで「生きているタグを from とするリダイレクト」が残ることがある
 * （消えた id を引くための表なので、生きた id 発の行は意味を持たない）。
 */
export async function purgeLiveTagRedirects(tx: Prisma.TransactionClient): Promise<number> {
  return tx.$executeRaw`DELETE FROM tag_redirects WHERE from_tag_id IN (SELECT id FROM tags)`;
}
