/**
 * 責務: ページめくりアニメーション（ページ送りモードのキー/タップ/ホイール操作を
 *       スライド表示するか）の ON/OFF を **端末ごと**（localStorage）に保持する。
 * 利用元: useDocumentViewerOrchestrator（プログラム的ページ送りをアニメ化するか判定）→
 *         DocumentSettingsDialog のスイッチ行で切替
 * 依存: safeLocalStorage（例外安全な localStorage ラッパー）
 * 注意: サーバー保存の DocumentViewerSettings とは別系統（端末依存の好み。画質モード
 *       usePageQualityMode と同じ方針）。既定は ON（未保存 → true、"0" のみ OFF）。
 *       usePageQualityMode 同様プレーンな useState で、初回マウント時に localStorage を1回読む。
 */
import { useState } from 'react';
import { safeGetItem, safeSetItem } from '../../../utils/safeLocalStorage';

const LS_KEY = 'ta:viewer:document:pageAnimation';

/** 未保存は ON（true）。明示的に "0" のときだけ OFF */
function load(): boolean {
  return safeGetItem(LS_KEY) !== '0';
}

export interface DocumentPageAnimationPref {
  enabled: boolean;
  setEnabled: (v: boolean) => void;
}

export function useDocumentPageAnimationPref(): DocumentPageAnimationPref {
  const [enabled, setEnabledState] = useState<boolean>(() => load());

  const setEnabled = (v: boolean) => {
    safeSetItem(LS_KEY, v ? '1' : '0');
    setEnabledState(v);
  };

  return { enabled, setEnabled };
}
