/**
 * 責務: 動画の既定画質（端末ローカル）の読み書き。新規再生の初期画質に使い、変更時は永続化する。
 * 利用元: useVideoViewerOrchestrator（初期画質）/ VideoSettingsPanel（既定の表示・変更）/
 *       playQueueDispatch（ビューアー外でキューが開くセッションの初期画質）
 * 依存: safeLocalStorage（例外安全な localStorage ラッパー）
 * 注意: 画質は HW 非依存の端末設定のため localStorage 保存（コーデック優先はサーバ保存と別管理）。
 */
import { useState } from 'react';
import { safeGetItem, safeSetItem } from '../../utils/safeLocalStorage';
import type { VideoQuality } from '../../types/video';

const LS_KEY = 'ta:video:quality';
const QUALITIES: VideoQuality[] = ['original', '1080p', '720p', '480p', '360p'];

/**
 * 保存済みの既定画質を読む。フックを呼べない場所（キューがビューアー外で
 * セッションを開く経路）から使うため関数として公開している。
 */
export function loadDefaultQuality(): VideoQuality {
  const s = safeGetItem(LS_KEY);
  return s && (QUALITIES as string[]).includes(s) ? (s as VideoQuality) : 'original';
}

/**
 * メニューに出す現在の画質。サーバーは一覧（元の動画より低い画質 + original）に無い画質を
 * original へ丸めて再生するので、表示もそれに合わせる。保存済みの既定は書き換えない
 * （4K の動画では 1080p として効かせたいため）。一覧が空（記述子の読み込み前）ならそのまま。
 */
export function shownQuality(quality: VideoQuality, qualities: VideoQuality[]): VideoQuality {
  return qualities.length === 0 || qualities.includes(quality) ? quality : 'original';
}

export function useVideoDefaultQuality() {
  const [quality, setQualityState] = useState<VideoQuality>(() => loadDefaultQuality());
  const setQuality = (q: VideoQuality) => {
    safeSetItem(LS_KEY, q);
    setQualityState(q);
  };
  return { quality, setQuality };
}
