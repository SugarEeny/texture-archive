import type { Prisma } from '../../prismaClient';
import type { TagDraft } from './parseTagRow';
import { tagParentIds } from './columns';
import type { TagSnapshot, TagSnapshotRow } from './snapshot';

/**
 * タグの書き込み。**中間状態の UNIQUE 衝突を避けるために段を分ける**。
 *
 * `Tag @@unique([title, primaryParentId])` は即時評価で遅延できないので、行ごとの UPDATE では
 * A↔B のタイトル入れ替えが必ず落ちる。そこで **鍵が変わる行の `primaryParentId` を一度 NULL へ
 * 退避**してからタイトルを書き、最後に親を戻す。SQLite の UNIQUE は NULL 同士を区別しないので、
 * 「同じタイトルが複数・親は NULL」という中間状態を DB が受け付ける。
 * 偽のタイトル（センチネル）を発明せずに済むのが利点。
 *
 * **変更のある行だけ書く。** 全行が「変更なし」の CSV は 1 文も発行しない。
 */

export interface TagWriteUnit {
  draft: TagDraft;
  existing: TagSnapshotRow;
  /** title か primaryParentId が変わる（＝一時退避が要る） */
  parks: boolean;
  titleOrCategory: boolean;
  primaryParent: boolean;
  parents: boolean;
  aliases: boolean;
}

export interface TagWritePlan {
  updates: TagWriteUnit[];
  creates: TagDraft[];
}

function sameIds(a: readonly number[], b: readonly number[]): boolean {
  return a.length === b.length && a.every((v, i) => v === b[i]);
}

function sameStrings(a: readonly string[], b: readonly string[]): boolean {
  const x = [...a].sort();
  const y = [...b].sort();
  return x.length === y.length && x.every((v, i) => v === y[i]);
}

/**
 * 何をどう書くかを決める純粋関数。DB を触らないので、退避が要るかどうかの判断を
 * 表で網羅テストできる。
 */
export function planTagWrites(drafts: readonly TagDraft[], snapshot: TagSnapshot): TagWritePlan {
  const updates: TagWriteUnit[] = [];
  const creates: TagDraft[] = [];
  for (const draft of drafts) {
    if (draft.id === null) {
      creates.push(draft);
      continue;
    }
    const existing = snapshot.byId.get(draft.id);
    if (!existing) continue;
    const titleChanged = draft.title !== existing.title;
    const categoryChanged = draft.categoryId !== existing.categoryId;
    const primaryChanged = draft.primaryParentId !== existing.primaryParentId;
    const unit: TagWriteUnit = {
      draft,
      existing,
      parks: titleChanged || primaryChanged,
      titleOrCategory: titleChanged || categoryChanged,
      primaryParent: primaryChanged,
      // 比較の相手は tagToCells と同じ「和」。生の TagRelation と比べると、
      // 「主たる親はあるが関係が無い」行が毎回「変更あり」に見えてしまう
      parents: !sameIds(draft.parentIds, tagParentIds(existing)),
      aliases: !sameStrings(draft.aliases, existing.aliases)
    };
    if (unit.titleOrCategory || unit.primaryParent || unit.parents || unit.aliases) {
      updates.push(unit);
    }
  }
  return { updates, creates };
}

export async function commitTags(
  tx: Prisma.TransactionClient,
  drafts: readonly TagDraft[],
  snapshot: TagSnapshot
): Promise<void> {
  const { updates, creates } = planTagWrites(drafts, snapshot);

  // 1. 鍵が変わる行の親を一時退避する（title は据え置き）
  for (const unit of updates) {
    if (!unit.parks) continue;
    await tx.tag.update({ where: { id: unit.existing.id }, data: { primaryParentId: null } });
  }

  // 2. タイトルとカテゴリーを最終値へ。この時点で退避済みの行は親が NULL なので、
  //    同じタイトルが一時的に複数あっても UNIQUE に触れない
  for (const unit of updates) {
    if (!unit.titleOrCategory) continue;
    await tx.tag.update({
      where: { id: unit.existing.id },
      data: { title: unit.draft.title, categoryId: unit.draft.categoryId }
    });
  }

  // 3. 親を最終値へ。退避した行は元に戻す必要があるので primaryParent の変化が無くても書く
  for (const unit of updates) {
    if (!unit.parks && !unit.primaryParent) continue;
    await tx.tag.update({
      where: { id: unit.existing.id },
      data: { primaryParentId: unit.draft.primaryParentId }
    });
  }

  // 4-5. 子コレクションは差分のある行だけ全置換する
  for (const unit of updates) {
    if (unit.parents) {
      await tx.tagRelation.deleteMany({ where: { childId: unit.existing.id } });
      if (unit.draft.parentIds.length > 0) {
        await tx.tagRelation.createMany({
          data: unit.draft.parentIds.map((parentId) => ({ parentId, childId: unit.existing.id }))
        });
      }
    }
    if (unit.aliases) {
      await tx.tagAlias.deleteMany({ where: { tagId: unit.existing.id } });
      if (unit.draft.aliases.length > 0) {
        await tx.tagAlias.createMany({
          data: unit.draft.aliases.map((name) => ({ tagId: unit.existing.id, name }))
        });
      }
    }
  }

  // 6. 新規行。親と別名はネストで同じトランザクションに載せる
  //    （別々に書くと途中で落ちたときに「別名の無いタグ」が残りうる）
  for (const draft of creates) {
    await tx.tag.create({
      data: {
        title: draft.title,
        categoryId: draft.categoryId,
        primaryParentId: draft.primaryParentId,
        parents:
          draft.parentIds.length > 0
            ? { create: draft.parentIds.map((parentId) => ({ parentId })) }
            : undefined,
        aliases:
          draft.aliases.length > 0 ? { create: draft.aliases.map((name) => ({ name })) } : undefined
      }
    });
  }
}
