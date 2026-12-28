/**
 * 責務: 作品ごとに効かせる補間を1つに決め、画像へ当てる callback ref とダイアログ表示用の
 *        情報（ルールのタグ名）を返す。優先順位は 一時上書き > タグルール > 保存済みの既定値。
 * 利用元: useViewerOrchestrator（→ ViewerBody / ViewerSettingsDialog）
 * 依存: useViewerImageCommon / imageInterpolation (resolveInterpolation) /
 *       useImageRenderingRef / utils/tagUtils (formatTagName)
 * 注意:
 *   - **設定は自分で取得する**（`useViewerImageCommon` 経由）。`ContentsReadPage` →
 *     `ViewerBody` の props を増やさないため。GET は in-flight キャッシュで畳まれる。
 *   - **一時上書きは保存しない**（この作品を開いている間だけ）。ビューアの他の設定と挙動が違うので
 *     UI 側で必ず注記を出すこと（`buildInterpolationNote`）。
 *   - **上書きの破棄は effect ではなく派生で行う**。上書きに contentId を持たせて
 *     「今見ている作品のものだけ有効」と解釈する。effect で消すと作品切替直後の1フレームに
 *     前の作品の上書きが残る。また設定の保存や再取得を effect の依存に入れると
 *     ユーザーの一時変更を保存値で踏む（docs/patterns.md「外部ストアのソース切替」）。
 */
import { useState } from 'react';
import { formatTagName } from '../../utils/tagUtils';
import { resolveInterpolation, type InterpolationTag } from './imageInterpolation';
import { useViewerImageCommon } from './useViewerImageCommon';
import { useImageRenderingRef } from './useImageRenderingRef';
import type { ImageInterpolation } from '../../types/viewer';

export interface ImageInterpolationState {
  /** 実際に適用する補間（一時上書き > タグルール > 既定値）*/
  mode: ImageInterpolation;
  /** タグルールが実際に効いているときだけ、その出どころのタグ名。一時上書き中は null */
  ruleTagLabel: string | null;
  /** この作品を開いている間だけ有効な上書き。保存はしない */
  setMode: (mode: ImageInterpolation) => void;
  /** ビューアー本体の <img> に渡す callback ref */
  imgRef: (el: HTMLImageElement | null) => (() => void) | undefined;
}

interface Params {
  contentId: number;
  tags: readonly InterpolationTag[];
}

export function useImageInterpolation({ contentId, tags }: Params): ImageInterpolationState {
  const imageCommon = useViewerImageCommon();
  const [override, setOverride] = useState<{ contentId: number; mode: ImageInterpolation } | null>(
    null
  );

  const resolved = resolveInterpolation(imageCommon, tags);
  // 作品が変わったら上書きは無効。state を消さず派生で判定するので、切替直後の1フレームにも残らない
  const activeOverride = override && override.contentId === contentId ? override.mode : null;
  const mode = activeOverride ?? resolved.mode;

  // ルールが実際に効いているときだけ出どころを示す（上書き中は「自動適用中」ではないため出さない）
  const ruleTagLabel =
    activeOverride === null && resolved.tag
      ? formatTagName(resolved.tag.name, resolved.tag.primaryParentTitle)
      : null;

  const imgRef = useImageRenderingRef(mode);

  const setMode = (next: ImageInterpolation) => setOverride({ contentId, mode: next });

  return { mode, ruleTagLabel, setMode, imgRef };
}
