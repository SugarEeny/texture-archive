/**
 * 責務: 画質モード（auto + 手動 override）の管理と viewport ベースの自動解決
 * 利用元: useViewerOrchestrator
 * 依存: safeLocalStorage（例外安全な localStorage ラッパー） / window.innerWidth / resolveAutoQuality
 * 注意: viewport 判定はマウント時 1 回のみ。リサイズ後の再判定はしない（仕様）
 */
import { useState } from 'react';
import { safeGetItem, safeSetItem } from '../../utils/safeLocalStorage';
import type { PageQuality, PageQualityMode } from '../../types/pageQuality';
import { resolveAutoQuality } from './pageQualityAuto';

const LS_KEY = 'ta:viewer:pageQuality';

function loadMode(): PageQualityMode {
  const stored = safeGetItem(LS_KEY);
  if (stored === 'light' || stored === 'original') return stored;
  // 旧値の後方互換マッピング
  if (stored === 'low' || stored === 'medium') return 'light';
  if (stored === 'high') return 'original';
  return 'auto';
}

function resolveQuality(mode: PageQualityMode): PageQuality {
  if (mode !== 'auto') return mode;
  return resolveAutoQuality(window.innerWidth);
}

export interface UsePageQualityModeReturn {
  mode: PageQualityMode;
  resolved: PageQuality;
  setMode: (m: PageQualityMode) => void;
}

export function usePageQualityMode(): UsePageQualityModeReturn {
  const [mode, setModeState] = useState<PageQualityMode>(() => loadMode());
  const [resolved, setResolved] = useState<PageQuality>(() => resolveQuality(loadMode()));

  const setMode = (m: PageQualityMode) => {
    safeSetItem(LS_KEY, m);
    setModeState(m);
    setResolved(resolveQuality(m));
  };

  return { mode, resolved, setMode };
}
