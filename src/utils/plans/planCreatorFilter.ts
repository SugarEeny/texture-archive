// 取り込みのプランのクリエイターのキーと、選択の既定・確定結果の文を作る純関数。
// 型はサーバーの境界中立なモジュールから import する。

import type {
  PlanConfirmResponse,
  PlanCreatorItem
} from '../../../server/helpers/inbox/plans/planDtoTypes';

/** クリエイターのキー。`<platformId>:<creatorExternalId>`（決済の支払先のキーと同じ形） */
export function planCreatorKeyOf(
  item: Pick<PlanCreatorItem, 'platformId' | 'creatorExternalId'>
): string {
  return `${item.platformId}:${item.creatorExternalId}`;
}

/**
 * 選択の既定。覚えた対応 / 名前で一致（`creator`）→ 候補がちょうど 1 件ならその候補 → null（人が選ぶ）。
 * 決済の右ペイン（`useCreatorChoice`）と同じ規則。
 */
export function defaultPlanCreatorId(
  item: Pick<PlanCreatorItem, 'creator' | 'creatorCandidates'>
): number | null {
  return (
    item.creator?.id ?? (item.creatorCandidates.length === 1 ? item.creatorCandidates[0].id : null)
  );
}

/** 確定の結果の一文。結べなかった行（衝突）があれば名前を添える */
export function describePlanConfirmResult(res: PlanConfirmResponse): string {
  const { created, bound, conflicts } = res.plans;
  let text = `${created + bound} 件をマスタに反映しました（新規 ${created} ・ 結びつけ ${bound}）`;
  if (conflicts.length > 0) {
    const names = conflicts.map((c) => c.name).join('、');
    text += `。${conflicts.length} 件は結べませんでした（${names}）`;
  }
  return text;
}
