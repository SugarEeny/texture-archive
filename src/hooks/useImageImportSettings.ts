/**
 * 責務: 取り込む画像（アイコン・バナー）の加工設定の取得と更新。
 * 利用元: ImageImportSettingsSection
 * 依存: services/imageImportSettingsApi の getImageImportSettings / putImageImportSettings
 * 注意: PUT は**丸ごと差し替え**なので、対象（icon | banner）と項目（resize | webp）の入れ子を
 *       現在値へマージした完全な形を送る。更新は楽観的で、失敗時（admin 限定の 403 等）は
 *       直前の値へ巻き戻す（useUploadSettings と同じ作法）。
 */
import { useCallback, useEffect, useState } from 'react';
import {
  getImageImportSettings,
  putImageImportSettings,
  type ImageImportSettings,
  type ImageImportTargetSettings
} from '../services/imageImportSettingsApi';
import { logger } from '../utils/logger';

export type ImageImportTarget = keyof ImageImportSettings;
export type ImageImportGroup = keyof ImageImportTargetSettings;

export function useImageImportSettings() {
  const [settings, setSettings] = useState<ImageImportSettings | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    getImageImportSettings()
      .then((s) => {
        if (active) setSettings(s);
      })
      .catch((err) => {
        logger.error('useImageImportSettings', '取り込む画像の設定の取得に失敗しました', err);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const patchTarget = useCallback(
    <G extends ImageImportGroup>(
      target: ImageImportTarget,
      group: G,
      patch: Partial<ImageImportTargetSettings[G]>
    ) => {
      if (!settings) return;
      const prev = settings;
      const next: ImageImportSettings = {
        ...prev,
        [target]: { ...prev[target], [group]: { ...prev[target][group], ...patch } }
      };
      setSettings(next);
      putImageImportSettings(next).catch((err) => {
        logger.error('useImageImportSettings', '取り込む画像の設定の保存に失敗しました', err);
        setSettings(prev);
      });
    },
    [settings]
  );

  return { settings, loading, patchTarget };
}
