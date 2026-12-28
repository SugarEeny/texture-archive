import { useCallback, useState } from 'react';
import type { CreatorInboxItem } from '../../../services/api/inboxCreatorsApi';
import { creatorInboxKeyOf } from '../../../utils/creators/creatorInboxFilter';
import { defaultPlanCreatorId } from '../../../utils/plans/planCreatorFilter';

/** 選択の導出に要る欄だけ（旧プラン画面の暫定対応が `PlanCreatorItem` から組んで渡せるように） */
type ChoiceItem = Pick<
  CreatorInboxItem,
  'platformId' | 'externalId' | 'creator' | 'match' | 'creatorCandidates'
>;

/**
 * 詳細の最上部「マスタのクリエイター」の選択。3 つのタブが共有する。
 *
 * - 人が選ぶまでは既定（覚えた対応 → 名前一致 → 候補が 1 件ならそれ → 無し。`defaultPlanCreatorId`）。
 * - 選択は「どのクリエイターに対する選択か」を一緒に持ち、別のクリエイターでは無視する
 *   （effect で戻さない。`docs/lessons.md` の effect 内 setState の節）。
 * - `pickedCreatorId` は**人が既定と違う人を選んだときだけ**入る。決済の案を `creatorId` 付きで
 *   取り直すのはこのときだけ。既定と同じ人を選び直しても何も変えない。
 *   `null`（選ばない）を選んでも undefined のまま（取り直しはしない）。
 * - `changed` は選んだ人が**覚えた対応**（`match === 'remembered'` の `item.creator`）と違うこと
 *   （確定すると対応を覚え直す）。名前の一致が既定のときも true。未選択は false。
 */
export function useCreatorChoice(item: ChoiceItem | null) {
  const itemKey = item === null ? null : creatorInboxKeyOf(item);
  const [chosen, setChosen] = useState<{ key: string | null; id: number | null } | null>(null);
  const active = chosen !== null && chosen.key === itemKey ? chosen : null;

  const defaultId = item === null ? null : defaultPlanCreatorId(item);
  const selectedCreatorId = active !== null ? active.id : defaultId;

  const choose = useCallback(
    (id: number | null) => {
      if (active === null && id === defaultId) return;
      setChosen({ key: itemKey, id });
    },
    [active, defaultId, itemKey]
  );

  const pickedCreatorId = active?.id ?? undefined;
  const changed =
    selectedCreatorId !== null &&
    !(item?.match === 'remembered' && item.creator?.id === selectedCreatorId);
  return { selectedCreatorId, choose, pickedCreatorId, changed };
}
