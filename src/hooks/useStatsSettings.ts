/**
 * 責務: 統計設定（サーバー全体 = 集計の意味 / 個人 = 記録の ON/OFF）の取得と更新。
 * 利用元: StatsSettingsPanel
 * 依存: api.getStatsSettings / putStatsSettings / getUserStatsSettings / putUserStatsSettings
 * 注意: PUT はどちらも**丸ごと差し替え**（部分送信は送らなかったキーがサーバー既定へ戻る）。
 *       そのため常に現在値へパッチを当てた完全な形を送り、失敗時は直前の値へ巻き戻す
 *       （全体設定の PUT は admin 限定で 403 になり得るため、UI を嘘のまま残さない）。
 */
import { useCallback, useEffect, useState } from 'react';
import { api } from '../services/api';
import { logger } from '../utils/logger';
import type {
  StatsSettings,
  StatsReadKind,
  StatsIdleKind,
  UserStatsSettings
} from '../services/api';

export function useStatsSettings() {
  const [settings, setSettings] = useState<StatsSettings | null>(null);
  const [userSettings, setUserSettings] = useState<UserStatsSettings | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    // 互いに独立した GET なので並列。GET は全体設定も含めて全ユーザー可
    Promise.all([api.getStatsSettings(), api.getUserStatsSettings()])
      .then(([s, u]) => {
        if (!active) return;
        setSettings(s);
        setUserSettings(u);
      })
      .catch((err) => {
        logger.error('useStatsSettings', '統計設定の取得に失敗しました', err);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const patchSettings = useCallback(
    (patch: Partial<StatsSettings>) => {
      if (!settings) return;
      const prev = settings;
      const next = { ...prev, ...patch };
      setSettings(next);
      api.putStatsSettings(next).catch((err) => {
        logger.error('useStatsSettings', '統計設定の保存に失敗しました', err);
        setSettings(prev);
      });
    },
    [settings]
  );

  const setReadThreshold = useCallback(
    (kind: StatsReadKind, index: number) => {
      if (!settings) return;
      patchSettings({ readThresholdIndex: { ...settings.readThresholdIndex, [kind]: index } });
    },
    [settings, patchSettings]
  );

  const setIdleLimit = useCallback(
    (kind: StatsIdleKind, ms: number) => {
      if (!settings) return;
      patchSettings({ idleLimitMs: { ...settings.idleLimitMs, [kind]: ms } });
    },
    [settings, patchSettings]
  );

  const patchUserSettings = useCallback(
    (patch: Partial<UserStatsSettings>) => {
      if (!userSettings) return;
      const prev = userSettings;
      const next = { ...prev, ...patch };
      setUserSettings(next);
      api.putUserStatsSettings(next).catch((err) => {
        logger.error('useStatsSettings', '記録設定の保存に失敗しました', err);
        setUserSettings(prev);
      });
    },
    [userSettings]
  );

  return {
    settings,
    userSettings,
    loading,
    patchSettings,
    setReadThreshold,
    setIdleLimit,
    patchUserSettings
  };
}
