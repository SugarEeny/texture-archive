import { planReadingFill } from '../publisherProfiles/planReadingFill';
import type { PublisherFillBasis, PublisherFillDto } from './publisherInboxDtoTypes';

/**
 * 届いたプロフィールを対応先の Publisher へ確定したら、何が入るか（純関数。`docs/inbox-extension.md` §21）。
 * 反映（`reflectPublisherProfileRow`）と同じ「空のときだけ・前に埋めた値は埋め直さない」で判定する。
 * Prisma に依存しないので、人が別の Publisher を選んだときにフロントも同じ判定をやり直す。
 *
 * `iconRemembered` は「前に埋めた画像が今届いている画像と同じ」こと（`mergePublisherInbox` がファイル名のハッシュで比べる）。
 */

/** 判定に使う対応先の Publisher の値 */
export interface PublisherFillTarget {
  id: number;
  iconPath: string | null;
  nameReading: string | null;
}

const isEmpty = (v: string | null) => v === null || v === '';

export function planPublisherFill(
  basis: PublisherFillBasis,
  target: PublisherFillTarget
): PublisherFillDto {
  // 覚えた印は反映先と組。反映先が違えば無いものとして扱う
  const sameTarget = basis.reflectedPublisherId === target.id;
  const icon = basis.hasIcon && isEmpty(target.iconPath) && !(sameTarget && basis.iconRemembered);
  const nameReading =
    planReadingFill({
      incoming: basis.nameReading,
      current: target.nameReading,
      remembered: sameTarget ? basis.reflectedNameReading : null
    }) === 'write';
  return { icon, nameReading };
}
