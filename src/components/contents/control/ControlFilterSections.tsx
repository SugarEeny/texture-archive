import { useFilterControls } from '../../../hooks/useFilterControls';
import { HoldingsGroup } from './filterGroups/HoldingsGroup';
import { AttributesGroup } from './filterGroups/AttributesGroup';
import { RatingGroup } from './filterGroups/RatingGroup';
import { DatesGroup } from './filterGroups/DatesGroup';

/**
 * フィルタータブの中身。4 グループ（所蔵 / 作品の属性 / 評価・消化 / 日付・価格）を縦に並べる。
 * 操作は useFilterControls 経由で即座に URL へ反映される。
 * フックはここで 1 回だけ呼び、各グループへは必要な分だけ渡す。
 */
export function ControlFilterSections() {
  const controls = useFilterControls();
  return (
    <>
      <HoldingsGroup {...controls} />
      <AttributesGroup {...controls} />
      <RatingGroup {...controls} />
      <DatesGroup {...controls} />
    </>
  );
}
