/**
 * 責務: 「全画像タイプで余白を共通にする」連動フラグの保持
 * 利用元: ViewerSettingsPanel（画像ビューア設定の余白チェックボックス）
 * 依存: safeLocalStorage（例外安全な localStorage ラッパー）
 * 注意: 端末固有設定のため localStorage のみに保存（サーバー settings.json には保存しない）
 */
import { useState } from 'react';
import { safeGetItem, safeSetItem } from '../../utils/safeLocalStorage';

const LS_KEY = 'ta:viewer:imageGapLinked';

export interface UseImageGapLinkedReturn {
  linked: boolean;
  setLinked: (v: boolean) => void;
}

export function useImageGapLinked(): UseImageGapLinkedReturn {
  const [linked, setLinkedState] = useState<boolean>(() => safeGetItem(LS_KEY) === 'true');
  const setLinked = (v: boolean) => {
    safeSetItem(LS_KEY, String(v));
    setLinkedState(v);
  };
  return { linked, setLinked };
}
