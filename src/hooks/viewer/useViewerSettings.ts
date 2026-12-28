/**
 * 責務: 画像系ビューア（manga/cg/image）の contentType 別・surface 別表示設定の読み取りと更新
 * 利用元: ContentsReadPage（ViewerBody への settings/update 供給）
 * 依存: utils/viewerSettingsCache (fetchViewerSettings / saveViewerSettings) / useViewerSurface
 * 注意: GET はモジュールキャッシュ経由で dedup される（文章ビューアーの
 *       useDocumentViewerSettings と同一 GET を共有）。text は表示設定の形が異なるため対象外。
 */
import { useState, useEffect } from 'react';
import { fetchViewerSettings, saveViewerSettings } from '../../utils/viewerSettingsCache';
import { useViewerSurface } from './useViewerSurface';
import type { ViewerSurfaceSettings, ViewerSettings, ImageViewerKey } from '../../types/viewer';

export function useViewerSettings(contentTypeId: string) {
  const [allSettings, setAllSettings] = useState<ViewerSettings | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const surface = useViewerSurface();

  useEffect(() => {
    fetchViewerSettings()
      .then(setAllSettings)
      .catch(() => {})
      .finally(() => setIsLoading(false));
  }, []);

  // 画像系ビューア専用フック（text は表示設定の形が異なるため対象外）
  const key = contentTypeId as ImageViewerKey;
  const settings = allSettings ? (allSettings[key]?.[surface] ?? null) : null;

  const update = async (partial: ViewerSurfaceSettings) => {
    if (!allSettings) return;
    const nextType = { ...allSettings[key], [surface]: partial };
    const next = { ...allSettings, [key]: nextType };
    const saved = await saveViewerSettings(next);
    setAllSettings(saved);
  };

  return { settings, allSettings, update, isLoading };
}
