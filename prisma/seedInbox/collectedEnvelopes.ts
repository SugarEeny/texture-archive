import { createAdder, type SeedCollectedItem } from './collectedItemBuilder';
import { addFlowItems } from './collectedItemsFlows';
import { addWorkItems } from './collectedItemsWorks';

export {
  collectedKey,
  type CollectedEnvelopeInput,
  type CollectedScenario,
  type SeedCollectedItem
} from './collectedItemBuilder';

/**
 * 取り込み画面を試すための作品の採録（`POST /api/inbox/collected` の封筒）。
 * 配列の順が投函順で、同じ鍵（platform + externalId）の 2 回目は 1 回目より後ろにある。
 * 画像（サムネイル）と作品ファイルの束（`files`）は入れていない。後段は `key` を鍵に付け足す。
 */
export function buildCollectedItems(base: Date): SeedCollectedItem[] {
  const adder = createAdder(base);
  addWorkItems(adder);
  addFlowItems(adder);
  return adder.items;
}
