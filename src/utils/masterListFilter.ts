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

/** ID でも探せる一覧の検索欄の案内文 */
export const MASTER_SEARCH_PLACEHOLDER = 'キーワード・ID で絞り込み';

/** ID を指す検索語。数字だけか、`#12` / `ID 12` / `ID: 12` */
const RECORD_ID_QUERY = /^(?:#|id[\s:]*)?(\d+)$/i;

/**
 * マスタ管理の一覧の検索欄で、検索語がこの行の ID を指しているか。名前の判定と OR で使う。
 *
 * 部分一致にすると「1」で 10 番台・100 番台が全部当たり、名前で探すときの邪魔になるので完全一致だけにする。
 * 名前に数字を含む行が多くて埋もれるときは、`#12` と書けば ID だけに当たる。全角は半角に直して見る
 */
export function matchesRecordId(id: number, query: string): boolean {
  const matched = RECORD_ID_QUERY.exec(query.normalize('NFKC').trim());
  return matched !== null && Number(matched[1]) === id;
}
