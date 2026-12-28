/**
 * 責務: 拡大時の補間（image-rendering）を決めるための純関数群
 *        ①作品のタグからどの補間を使うか解決する ②実測値から物理拡大率を出す
 *        ③その倍率で補間を切るかどうかを決める
 * 利用元: useImageInterpolation / useImageRenderingRef（どちらも useViewerOrchestrator 経由）
 * 依存: viewerZoomConstants (FIT_TOLERANCE) / types/viewer の設定型のみ（DOM に触れない）
 * 注意: **保存値は「意図」であり見た目そのものではない**。ユーザーが「補間なし」を選んでも、
 *       実際に pixelated を当てるのは物理的に拡大されているときだけで、縮小時は
 *       ジャギー・モアレを避けるため滑らかに描く（保存値は書き戻さない）。
 *       倍率が未確定（画像のデコード前・レイアウト前）は 0 とし、auto へ倒す。
 */
import { FIT_TOLERANCE } from './viewerZoomConstants';
import type {
  ImageInterpolation,
  ImageInterpolationRule,
  ViewerImageCommonSettings
} from '../../types/viewer';

/**
 * フロント側の出荷時デフォルト。
 *
 * サーバの `defaultViewerImageCommon` と同じ値を持つが、**値としては import しない**
 * （`server/helpers/appSettings/schema.ts` を値 import するとスキーマ一式がクライアントバンドルに載る）。
 * サーバ応答に `imageCommon` が無い場合のフォールバックに使う
 * （`docs/lessons.md`「サーバー応答は必ず出荷時デフォルトとマージしてから使う」）。
 */
export const DEFAULT_VIEWER_IMAGE_COMMON: ViewerImageCommonSettings = {
  interpolation: 'auto',
  interpolationRules: [],
  fitUpscale: false
};

/** タグルールの照合に必要な最小の形（`ContentDetail.tags` の要素がそのまま入る）*/
export interface InterpolationTag {
  id: number;
  name: string;
  primaryParentTitle?: string | null;
}

export interface InterpolationResolution {
  mode: ImageInterpolation;
  /** 一致したルール。既定値を使った場合は null */
  rule: ImageInterpolationRule | null;
  /** 一致した作品側のタグ。表示名の整形（formatTagName）は呼び出し側が行う */
  tag: InterpolationTag | null;
}

/**
 * 作品のタグにルールを突き合わせ、使う補間を決める。
 *
 * ルール配列は**上から順に評価し、最初に一致した1本だけ**を採用する（並び順 = 優先順位）。
 * 一致は `tagId` の完全一致のみで、階層（親子タグ）は展開しない
 * （作品一覧の絞り込みと同じ意味論に揃える）。
 */
export function resolveInterpolation(
  imageCommon: ViewerImageCommonSettings,
  tags: readonly InterpolationTag[]
): InterpolationResolution {
  // ルール側を外側で回す（作品のタグの並び順に結果が左右されないようにする）
  for (const rule of imageCommon.interpolationRules) {
    const tag = tags.find((t) => t.id === rule.tagId);
    if (tag) return { mode: rule.interpolation, rule, tag };
  }
  return { mode: imageCommon.interpolation, rule: null, tag: null };
}

/**
 * 配信された画像が物理ピクセルで何倍に引き伸ばされているかを返す。
 *
 * `naturalWidth` は**サーバが実際に配信した画像**の幅なので、画質「軽量」の 2048px 縮小や
 * PDF の 2048px 上限を呼び出し側で補正する必要が無い（原寸メタデータを使うとここを誤る）。
 * どちらかが 0（デコード前 / レイアウト前）なら未確定として 0 を返す。
 */
export function computePhysicalScale(cssWidth: number, naturalWidth: number, dpr: number): number {
  if (cssWidth <= 0 || naturalWidth <= 0) return 0;
  return (cssWidth / naturalWidth) * dpr;
}

/**
 * 実際に当てる `image-rendering` を決める。
 *
 * `FIT_TOLERANCE` を許容幅に使うのは、dot（物理等倍）モードが `getImgStyle` の
 * `Math.round` で 1.0017 のように 1 をわずかに超えるため。これを拡大とみなすと
 * 「等倍表示なのにドットが立つ」ことになる。
 */
export function resolveImageRendering(
  mode: ImageInterpolation,
  physicalScale: number
): 'auto' | 'pixelated' {
  if (mode !== 'pixelated') return 'auto';
  if (physicalScale <= 0) return 'auto';
  return physicalScale > 1 + FIT_TOLERANCE ? 'pixelated' : 'auto';
}
