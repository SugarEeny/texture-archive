/**
 * 責務: 重複検出設定（取り込み時に指紋を計算するか）の取得と更新。
 * 利用元: HashSettingsSection
 * 依存: services/duplicateSettingsApi の getDuplicateSettings / putDuplicateSettings
 * 注意: PUT は**丸ごと差し替え**なので、常に現在値へパッチを当てた完全な形を送る。
 *       更新は楽観的で、失敗時（admin 限定の 403 等）は直前の値へ巻き戻す
 *       （UI を嘘のまま残さない。useStatsSettings と同じ作法）。
 */
import { useCallback, useEffect, useState } from 'react';
import {
  getDuplicateSettings,
  putDuplicateSettings,
  type DuplicateSettings,
  type FingerprintOnUploadSettings
} from '../services/duplicateSettingsApi';
import { logger } from '../utils/logger';

export type FingerprintKind = keyof FingerprintOnUploadSettings;

export function useDuplicateSettings() {
  const [settings, setSettings] = useState<DuplicateSettings | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    getDuplicateSettings()
      .then((s) => {
        if (active) setSettings(s);
      })
      .catch((err) => {
        logger.error('useDuplicateSettings', '重複検出設定の取得に失敗しました', err);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const setFingerprintOnUpload = useCallback(
    (kind: FingerprintKind, enabled: boolean) => {
      if (!settings) return;
      const prev = settings;
      const next: DuplicateSettings = {
        fingerprintOnUpload: { ...prev.fingerprintOnUpload, [kind]: enabled }
      };
      setSettings(next);
      putDuplicateSettings(next).catch((err) => {
        logger.error('useDuplicateSettings', '重複検出設定の保存に失敗しました', err);
        setSettings(prev);
      });
    },
    [settings]
  );

  return { settings, loading, setFingerprintOnUpload };
}
