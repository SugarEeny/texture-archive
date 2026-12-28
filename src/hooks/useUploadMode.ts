/**
 * 責務: アップロード方式（端末ローカル）の読み書き。
 * tus = 標準（再開対応・TUS） / plain = シンプル（単一POST・Safari のストール回避用、再開不可）
 * 利用元: UploadQueueProvider（アップロード実行時の分岐）/ UploadMethodSection（切替 UI）
 * 依存: safeLocalStorage（例外安全な localStorage ラッパー）
 */
import { useState } from 'react';
import { safeGetItem, safeSetItem } from '../utils/safeLocalStorage';

export type UploadMode = 'tus' | 'plain';

const LS_KEY = 'ta:upload:mode';
const MODES: UploadMode[] = ['tus', 'plain'];

function load(): UploadMode {
  const s = safeGetItem(LS_KEY);
  return s && (MODES as string[]).includes(s) ? (s as UploadMode) : 'tus';
}

/** アップロード開始時に最新値を直接読む（React state を介さずキューの実処理から参照するため） */
export function getUploadMode(): UploadMode {
  return load();
}

export function useUploadMode() {
  const [mode, setModeState] = useState<UploadMode>(() => load());
  const setMode = (m: UploadMode) => {
    safeSetItem(LS_KEY, m);
    setModeState(m);
  };
  return { mode, setMode };
}
