/**
 * 責務: TUS アップロードのチェックサム検証 ON/OFF（端末ローカル）の読み書き。
 * 既定 ON。標準（tus）モード専用で、シンプル（plain）モードでは無効。
 * 利用元: UploadQueueProvider（onBeforeRequest の有効判定）/ UploadMethodSection（切替 UI）
 * 依存: safeLocalStorage（例外安全な localStorage ラッパー）
 */
import { useState } from 'react';
import { safeGetItem, safeSetItem } from '../utils/safeLocalStorage';

const LS_KEY = 'ta:upload:checksum';

/** LS には 'true' / 'false' 文字列で保存。未保存や不正値は既定 true。 */
function load(): boolean {
  return safeGetItem(LS_KEY) !== 'false';
}

/** アップロード開始時に最新値を直接読む（React state を介さずキューの実処理から参照するため）。 */
export function getUploadChecksum(): boolean {
  return load();
}

export function useUploadChecksum() {
  const [checksum, setChecksumState] = useState<boolean>(() => load());
  const setChecksum = (v: boolean) => {
    safeSetItem(LS_KEY, v ? 'true' : 'false');
    setChecksumState(v);
  };
  return { checksum, setChecksum };
}
