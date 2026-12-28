import { includesMatch } from './kanaMatch';

/**
 * マスタ一覧（クリエイター / 出版社 / シリーズ）の絞り込み欄の当たり判定。
 *
 * 見つけやすくするための緩い判定（大小を畳んだ部分一致）で、同一性の判定
 * （`entityNameMatch.ts`）とは別物。統合・改名で消えた旧名でも探せるよう、別名にも当てる。読み（`nameReading`。パブリッシャーのみ）も名前と同じく当てる。
 */
export function matchesMasterSearch(
  entity: { name: string; aliases: readonly string[]; nameReading?: string | null },
  query: string
): boolean {
  if (query === '') return true;
  if (includesMatch(entity.name, query)) return true;
  if (entity.nameReading && includesMatch(entity.nameReading, query)) return true;
  return entity.aliases.some((a) => includesMatch(a, query));
}
