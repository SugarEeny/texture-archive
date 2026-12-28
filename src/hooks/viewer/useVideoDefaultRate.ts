/**
 * 責務: デフォルト再生速度（端末ローカル）の読み書き。
 *       動画を新しく開く際の初期 playbackRate を保持する。
 * 利用元: VideoSettingsPanel（設定変更）/ useVideoController（マウント時初期値の読み出し）
 * 依存: safeLocalStorage（例外安全な localStorage ラッパー）
 * 注意: プリセット外の値は既定 (1) に戻す。ライブ変更（</>キーやメニュー）は書き戻さない。
 */
import { useState } from 'react';
import { safeGetItem, safeSetItem } from '../../utils/safeLocalStorage';

const LS_KEY = 'ta:video:rate';
export const RATE_OPTIONS = [0.5, 0.75, 1, 1.25, 1.5, 2] as const;
export type VideoRate = (typeof RATE_OPTIONS)[number];
const DEFAULT_RATE: VideoRate = 1;

export function loadDefaultRate(): VideoRate {
  const s = safeGetItem(LS_KEY);
  if (s === null) return DEFAULT_RATE;
  const n = Number(s);
  return (RATE_OPTIONS as readonly number[]).includes(n) ? (n as VideoRate) : DEFAULT_RATE;
}

export function useVideoDefaultRate() {
  const [defaultRate, setDefaultRateState] = useState<VideoRate>(() => loadDefaultRate());
  const setDefaultRate = (r: VideoRate) => {
    safeSetItem(LS_KEY, String(r));
    setDefaultRateState(r);
  };
  return { defaultRate, setDefaultRate };
}
