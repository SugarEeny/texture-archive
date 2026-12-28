import { planPublisherFill } from '../../../server/helpers/inbox/publisherInbox/planPublisherFill';
import type { PublisherFillDto, PublisherInboxItem } from '../../services/api/inboxPublishersApi';
import type { PublisherSelection } from './publisherInboxView';

export interface PublisherFillTargetLike {
  id: number;
  iconPath: string | null;
  nameReading: string | null;
}

/**
 * 今の選択へ確定したら入る項目。選択が既定（覚えた対応 → 候補）のままならサーバーが計算した `item.fill`。
 * 人が別の Publisher を選んだときは、サーバーと同じ純関数 `planPublisherFill` を `fillBasis` と
 * 選んだ Publisher の値でやり直す。選択肢に無い Publisher は材料が無いので null。
 */
export function publisherFillFor(
  item: PublisherInboxItem,
  selection: PublisherSelection | null,
  targets: ReadonlyMap<number, PublisherFillTargetLike>
): PublisherFillDto | null {
  if (selection === null) return null;
  const defaultId = (item.remembered ?? item.candidate)?.id ?? null;
  if (selection.id === defaultId) return item.fill;
  const target = targets.get(selection.id);
  return target ? planPublisherFill(item.fillBasis, target) : null;
}

/** 反映内容の列に縦に並べる項目名（入るものだけ） */
export function fillLabels(fill: PublisherFillDto | null): string[] {
  const labels: string[] = [];
  if (fill?.icon) labels.push('アイコン');
  if (fill?.nameReading) labels.push('読み');
  return labels;
}
