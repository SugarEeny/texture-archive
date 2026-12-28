/**
 * 責務: 取り込みダイアログの「束の選び方の環境」（設定の本体の優先順・差分の作品形式の既定・既存の差分の数）を作る。
 * 利用元: useAddCollectedWiring
 * 依存: services/uploadSettingsApi の getUploadSettings（GET は誰でも読める）
 * 注意: `enabled`（採録の取り込み中）の間だけ読む。読み込み中と失敗時は出荷時の既定値で、ダイアログは待たせない。
 *       優先順は手で書き換えられうるので必ず `normalizeKindOrder` を通す。
 */
import { useEffect, useMemo, useState } from 'react';
import { getUploadSettings, type UploadsSettings } from '../../services/uploadSettingsApi';
import { normalizeKindOrder } from '../../utils/collected/collectedFileKindOrder';
import {
  DEFAULT_COLLECTED_FILES_ENV,
  type CollectedFilesEnv
} from '../../utils/collected/collectedFilesChoice';
import { logger } from '../../utils/logger';

interface Params {
  enabled: boolean;
  /** 今の差分スロットの数（「差分 N」の N の起点） */
  existingVariantCount: number;
}

export function useInboxMainKindOrder({
  enabled,
  existingVariantCount
}: Params): CollectedFilesEnv {
  const [settings, setSettings] = useState<UploadsSettings | null>(null);

  useEffect(() => {
    if (!enabled) return;
    let active = true;
    getUploadSettings()
      .then((s) => {
        if (active) setSettings(s);
      })
      .catch((err) => {
        logger.warn('useInboxMainKindOrder', '設定を読めないため既定値で続けます', { err });
      });
    return () => {
      active = false;
    };
  }, [enabled]);

  return useMemo(
    () => ({
      kindOrder: settings
        ? normalizeKindOrder(settings.inboxMainKindOrder)
        : DEFAULT_COLLECTED_FILES_ENV.kindOrder,
      variantDefaults: settings
        ? settings.inboxVariantContentTypes
        : DEFAULT_COLLECTED_FILES_ENV.variantDefaults,
      existingVariantCount
    }),
    [settings, existingVariantCount]
  );
}
