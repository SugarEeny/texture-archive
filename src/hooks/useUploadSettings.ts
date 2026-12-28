/**
 * 責務: アップロードの安全弁設定（1ファイルの上限・ディスク予約）の取得と更新。
 * 利用元: UploadSettingsPanel
 * 依存: services/uploadSettingsApi の getUploadSettings / putUploadSettings
 * 注意: PUT は**丸ごと差し替え**なので、常に現在値へパッチを当てた完全な形を送る。
 *       更新は楽観的で、失敗時（admin 限定の 403 等）は直前の値へ巻き戻す
 *       （UI を嘘のまま残さない。useDuplicateSettings と同じ作法）。
 */
import { useCallback, useEffect, useState } from 'react';
import {
  getUploadSettings,
  putUploadSettings,
  type UploadsSettings
} from '../services/uploadSettingsApi';
import { logger } from '../utils/logger';

export function useUploadSettings() {
  const [settings, setSettings] = useState<UploadsSettings | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    getUploadSettings()
      .then((s) => {
        if (active) setSettings(s);
      })
      .catch((err) => {
        logger.error('useUploadSettings', 'アップロード設定の取得に失敗しました', err);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const patchSettings = useCallback(
    (patch: Partial<UploadsSettings>) => {
      if (!settings) return;
      const prev = settings;
      const next: UploadsSettings = { ...prev, ...patch };
      setSettings(next);
      putUploadSettings(next).catch((err) => {
        logger.error('useUploadSettings', 'アップロード設定の保存に失敗しました', err);
        setSettings(prev);
      });
    },
    [settings]
  );

  return { settings, loading, patchSettings };
}
