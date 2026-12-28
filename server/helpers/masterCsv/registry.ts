import { MASTER_CSV_KIND_IDS, type MasterCsvKindId } from './dto';
import type { MasterCsvKind } from './kind';
import { tagsCsvKind } from './tags';
import { tagCategoriesCsvKind } from './tagCategories';

/**
 * マスタ CSV の種目宣言。**新しい種目はここに 1 エントリ足すだけで増やせる**
 * （`exportKinds.ts` × `exportItems.ts` と同じ流儀）。
 *
 * 増やすときに併せて要るのは次の 3 つだけ:
 *   1. `server/helpers/masterCsv/<kind>/index.ts`（columns / exportRows / plan / commit）
 *   2. `dto.ts` の `MASTER_CSV_KIND_IDS` へ id 追加
 *      （型が `Record<MasterCsvKindId, ...>` なので、フロントの `masterCsvViews` も
 *       追随するまでコンパイルが通らない ＝ 両側の 1:1 が機械強制される）
 *   3. `src/components/master/csv/masterCsvViews.ts` のラベルと説明
 *
 * **金額を持つ種目（SubscriptionPlan / SubscriptionContract）を足すときは、
 * `apiScopeRules.ts` のワイルドカードより前に専用ルールを置くこと。**
 * 置かないと `master:read` のキーへ金額が漏れる。
 */
export const MASTER_CSV_KINDS: Readonly<Record<MasterCsvKindId, MasterCsvKind>> = {
  tags: tagsCsvKind,
  'tag-categories': tagCategoriesCsvKind
};

export function findMasterCsvKind(id: string): MasterCsvKind | undefined {
  return (MASTER_CSV_KIND_IDS as readonly string[]).includes(id)
    ? MASTER_CSV_KINDS[id as MasterCsvKindId]
    : undefined;
}
