import { randomUUID } from 'node:crypto';
import type { Prisma } from '../../prismaClient';
import { HttpError } from '../../HttpError';
import type { TagCategorySnapshot } from './index';

/**
 * カテゴリーの書き込み。名前は**センチネル 2 パス**。
 *
 * `TagCategory.name` は NOT NULL + UNIQUE なので、タグのように NULL へ退避できない。
 * A↔B の入れ替えは行ごとの UPDATE では必ず落ちるため、一度あり得ない名前へ逃がしてから
 * 最終名へ書き直す。センチネルが既存名・目的名のいずれとも衝突しないことを構築時に確かめる
 * （起こり得ないが、黙って別の行を壊すよりは 500 で止める）。
 */

export interface CategoryWrite {
  id: number;
  name: string;
  autoSplit: boolean;
}

export function buildSentinel(id: number): string {
  return `__ta_csv_tmp_${randomUUID()}_${id}`;
}

export async function commitTagCategories(
  tx: Prisma.TransactionClient,
  updates: readonly CategoryWrite[],
  creates: readonly Omit<CategoryWrite, 'id'>[],
  snapshot: TagCategorySnapshot
): Promise<void> {
  const changed = updates.filter((u) => snapshot.byId.get(u.id)?.name !== u.name);
  if (changed.length > 0) {
    const taken = new Set([...snapshot.rows.map((r) => r.name), ...changed.map((c) => c.name)]);
    const parked = changed.map((c) => ({ ...c, sentinel: buildSentinel(c.id) }));
    for (const item of parked) {
      if (taken.has(item.sentinel)) {
        throw new HttpError(500, '一時名の生成に失敗しました');
      }
    }
    for (const item of parked) {
      await tx.tagCategory.update({ where: { id: item.id }, data: { name: item.sentinel } });
    }
    for (const item of parked) {
      await tx.tagCategory.update({ where: { id: item.id }, data: { name: item.name } });
    }
  }
  for (const { id, autoSplit } of updates) {
    if (snapshot.byId.get(id)?.autoSplit === autoSplit) continue;
    await tx.tagCategory.update({ where: { id }, data: { autoSplit } });
  }
  for (const { name, autoSplit } of creates) {
    await tx.tagCategory.create({ data: { name, autoSplit } });
  }
}
