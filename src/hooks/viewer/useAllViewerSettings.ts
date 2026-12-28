/**
 * 責務: 全コンテンツタイプ(manga/cg/image)のビューア設定を 1 回の取得で保持し、surface 単位で即保存する
 *        画像ビューア共通設定（imageCommon: 拡大時の補間）も同じ 1 回の取得から配る
 * 利用元: ViewerSettingsPanel（設定画面のビューアグループ）/ ViewerInterpolationSection（imageCommon）
 * 依存: utils/viewerSettingsCache (fetchViewerSettings / saveViewerSettings)
 *       hooks/viewer/imageInterpolation (DEFAULT_VIEWER_IMAGE_COMMON)
 * 注意: 1 種だけ扱う useViewerSettings と異なり、3 種を 1 回の GET でまとめて扱う（GET の多重発行を避ける）
 *       update/updateAllGap は surface ('pc' | 'sp') 単位で変更し、他 surface は保持する
 *       imageCommon は**必ず出荷時デフォルトとマージしてから**返す。サーバの zod `.default()` に頼ると、
 *       補完前の値を返す旧ビルドのサーバープロセス相手にラジオが未選択になる
 *       （docs/lessons.md「サーバー応答は必ず出荷時デフォルトとマージしてから使う」）
 *       保存は全体 PUT。他タイプを吹き飛ばさないよう必ず allSettings 全体を土台にする
 */
import { useEffect, useState } from 'react';
import { fetchViewerSettings, saveViewerSettings } from '../../utils/viewerSettingsCache';
import { applyImageGapToAll } from '../../components/viewer/viewerSettingsOptions';
import { DEFAULT_VIEWER_IMAGE_COMMON } from './imageInterpolation';
import type {
  ViewerSurfaceSettings,
  ViewerSurface,
  ViewerSettings,
  ViewerImageCommonSettings,
  ImageViewerKey
} from '../../types/viewer';

export interface UseAllViewerSettingsReturn {
  allSettings: ViewerSettings | null;
  /** 出荷時デフォルトとマージ済みの画像ビューア共通設定（取得前も既定値が入る） */
  imageCommon: ViewerImageCommonSettings;
  update: (
    key: ImageViewerKey,
    surface: ViewerSurface,
    partial: ViewerSurfaceSettings
  ) => Promise<void>;
  updateAllGap: (surface: ViewerSurface, gap: number) => Promise<void>;
  updateImageCommon: (next: ViewerImageCommonSettings) => Promise<void>;
  isLoading: boolean;
}

export function useAllViewerSettings(): UseAllViewerSettingsReturn {
  const [allSettings, setAllSettings] = useState<ViewerSettings | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    fetchViewerSettings()
      .then(setAllSettings)
      .catch(() => {})
      .finally(() => setIsLoading(false));
  }, []);

  const update = async (
    key: ImageViewerKey,
    surface: ViewerSurface,
    partial: ViewerSurfaceSettings
  ) => {
    if (!allSettings) return;
    const nextType = { ...allSettings[key], [surface]: partial };
    const saved = await saveViewerSettings({ ...allSettings, [key]: nextType });
    setAllSettings(saved);
  };

  const updateAllGap = async (surface: ViewerSurface, gap: number) => {
    if (!allSettings) return;
    const saved = await saveViewerSettings(applyImageGapToAll(allSettings, surface, gap));
    setAllSettings(saved);
  };

  const updateImageCommon = async (next: ViewerImageCommonSettings) => {
    if (!allSettings) return;
    const saved = await saveViewerSettings({ ...allSettings, imageCommon: next });
    setAllSettings(saved);
  };

  // マージは毎レンダー行う（実質固定コストで、キャッシュより「必ず既定が入る」ことを優先する）
  const imageCommon: ViewerImageCommonSettings = {
    ...DEFAULT_VIEWER_IMAGE_COMMON,
    ...allSettings?.imageCommon
  };

  return { allSettings, imageCommon, update, updateAllGap, updateImageCommon, isLoading };
}
