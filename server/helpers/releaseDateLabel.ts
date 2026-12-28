/**
 * 作品の `releaseDate`（その作品が世に出た日）の画面上の呼び名。
 *
 * 値と項目は 1 つのまま、呼び名だけをプラットフォームの種別で変える。販売サイトなら発売日だが、
 * 投稿サイトには発売という概念が無い（拡張側 `docs/server-request-date-label.md`）。
 *
 * 呼び名の表はここ 1 か所に置き、フロントは `src/utils/releaseDateLabel.ts` から再 export して使う
 * （表を写すと片方だけ変わる）。純粋なファイルに保つこと（フロントのバンドルに入る）。
 */

import type { PlatformType } from './platformUtils';

/** 種別ごとの呼び名。定期購読は作家プランの投稿と定額サービスの配信の両方に通る「公開日」 */
export const RELEASE_DATE_LABELS: Readonly<Record<PlatformType, string>> = {
  purchase: '発売日',
  subscription: '公開日',
  social_media: '投稿日'
};

/** 種別が無い作品と、種別の混ざる画面（一覧のソート・絞り込み・一括反映）で使う中立語 */
export const NEUTRAL_RELEASE_DATE_LABEL = 'リリース日';

/**
 * 種別から呼び名を引く。Platform.type は自由な String 列で、作品詳細の platformType には
 * 'other' もあるため、知らない値は中立語へ倒す（描画中に呼ばれるので throw しない）
 */
export function releaseDateLabelOf(type: string | null | undefined): string {
  if (type != null && Object.prototype.hasOwnProperty.call(RELEASE_DATE_LABELS, type)) {
    return RELEASE_DATE_LABELS[type as PlatformType];
  }
  return NEUTRAL_RELEASE_DATE_LABEL;
}
