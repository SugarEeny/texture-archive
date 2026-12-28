/**
 * 責務: ファイル一覧サムネイルの時刻オフセット（端末ローカル）の読み書き。
 *       VideoFileRow がどの位置のフレームをサムネにするかを制御する。
 * 利用元: VideoFileListBody（offsetMs を VideoFileRow へ渡す）/ VideoSettingsPanel（設定変更）
 * 依存: safeLocalStorage（例外安全な localStorage ラッパー）
 * 注意: プリセット外の値は既定 (3000ms) に戻す。短尺クリップのクランプは VideoFileRow 側で行う。
 */
import { useState } from 'react';
import { safeGetItem, safeSetItem } from '../../utils/safeLocalStorage';

const LS_KEY = 'ta:video:thumbnailOffset';
export const THUMB_OFFSET_OPTIONS = [0, 1000, 3000, 5000, 10000] as const;
export type VideoThumbnailOffset = (typeof THUMB_OFFSET_OPTIONS)[number];
const DEFAULT_OFFSET: VideoThumbnailOffset = 3000;

function load(): VideoThumbnailOffset {
  const s = safeGetItem(LS_KEY);
  if (s === null) return DEFAULT_OFFSET;
  const n = Number(s);
  return (THUMB_OFFSET_OPTIONS as readonly number[]).includes(n)
    ? (n as VideoThumbnailOffset)
    : DEFAULT_OFFSET;
}

export function useVideoThumbnailOffset() {
  const [offsetMs, setOffsetState] = useState<VideoThumbnailOffset>(() => load());
  const setOffsetMs = (ms: VideoThumbnailOffset) => {
    safeSetItem(LS_KEY, String(ms));
    setOffsetState(ms);
  };
  return { offsetMs, setOffsetMs };
}
