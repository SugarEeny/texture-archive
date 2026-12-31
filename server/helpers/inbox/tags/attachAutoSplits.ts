import { suggestSplit } from '../../../../src/utils/tagSplit';
import { lookupAutoSplitTagIds } from '../../autoSplitTags';
import type { Prisma } from '../../prismaClient';
import { COLLECTED_TAGS, UNREGISTERED } from './loadTagInbox';

/** 採録に出てくる未登録の表記のうち、`decided` のどれかそのものか、それを括弧の外か中に持つもの */
async function findAffected(
  tx: Prisma.TransactionClient,
  decided: ReadonlySet<string>
): Promise<string[]> {
  const rows = await tx.$queryRaw<{ name: string }[]>`
    SELECT DISTINCT j.value AS name FROM ${COLLECTED_TAGS} WHERE ${UNREGISTERED}`;
  return rows
    .map((row) => row.name)
    .filter((name) => {
      if (decided.has(name)) return true;
      const split = suggestSplit(name);
      return split !== null && [split.base, ...split.inner].some((part) => decided.has(part));
    });
}

/**
 * 登録・別名・分けるで `decided` の名前を決めた結果、自動で分かれるようになった `キャラA(制服)` を、
 * 採録に持つ登録済みの作品へ付ける。分かれた表記は未登録の一覧から消えるので、ここで付けないと
 * その作品に付ける機会が無くなる。付けた表記を返す。
 *
 * 表記 → タグの対応を SQL で結ぶと索引の無い総当たりになる（`attachToWorks` のコメント）ため、
 * 表記と作品の組を 1 回読み、付ける行を組み立ててから 1 文で書く
 */
export async function attachAutoSplits(
  tx: Prisma.TransactionClient,
  decided: readonly string[]
): Promise<string[]> {
  if ((await tx.tagCategory.count({ where: { autoSplit: true } })) === 0) return [];
  const names = await findAffected(tx, new Set(decided));
  const tagIdsByName = await lookupAutoSplitTagIds(names, tx);
  if (tagIdsByName.size === 0) return [];

  const splitNames = [...tagIdsByName.keys()];
  const works = await tx.$queryRaw<{ name: string; id: bigint }[]>`
    SELECT DISTINCT j.value AS name, c.id AS id FROM ${COLLECTED_TAGS}
    JOIN contents c
      ON c.platform_id = m.platform_id AND c.external_id = m.external_id AND c.deleted_at IS NULL
    WHERE j.value IN (SELECT value FROM json_each(${JSON.stringify(splitNames)}))`;
  const rows = works.flatMap(({ name, id }) =>
    tagIdsByName.get(name)!.map((tagId) => [Number(id), tagId])
  );
  await tx.$executeRaw`
    INSERT OR IGNORE INTO content_tag_assignment (content_id, tag_id)
    SELECT json_extract(value, '$[0]'), json_extract(value, '$[1]')
    FROM json_each(${JSON.stringify(rows)})`;
  return splitNames;
}
