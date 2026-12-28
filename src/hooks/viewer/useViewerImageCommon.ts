/**
 * 責務: 画像系ビューアの共通設定（`imageCommon`）を取得し、出荷時デフォルトとマージして返す。
 * 利用元: useImageInterpolation / useFitUpscale
 * 依存: viewerSettingsCache (fetchViewerSettings) / imageInterpolation (DEFAULT_VIEWER_IMAGE_COMMON)
 * 注意:
 *   - **設定は自分で取得する**。`ContentsReadPage` → `ViewerBody` の props を増やさないため。
 *     `fetchViewerSettings` はモジュールレベルの in-flight Promise キャッシュなので、
 *     複数のフックから呼んでも GET は 1 回に畳まれる。
 *   - サーバ応答は必ず出荷時デフォルトとマージする（旧ビルドのサーバーが補完前の値を返し得る）。
 */
import { useEffect, useState } from 'react';
import { fetchViewerSettings } from '../../utils/viewerSettingsCache';
import { DEFAULT_VIEWER_IMAGE_COMMON } from './imageInterpolation';
import type { ViewerImageCommonSettings } from '../../types/viewer';

export function useViewerImageCommon(): ViewerImageCommonSettings {
  const [imageCommon, setImageCommon] = useState<ViewerImageCommonSettings>(
    DEFAULT_VIEWER_IMAGE_COMMON
  );

  useEffect(() => {
    let cancelled = false;
    fetchViewerSettings()
      .then((settings) => {
        if (cancelled) return;
        setImageCommon({ ...DEFAULT_VIEWER_IMAGE_COMMON, ...settings.imageCommon });
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  return imageCommon;
}
