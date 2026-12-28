/**
 * 責務: 音量の維持スコープ（端末ローカル）の読み書き。設定画面から維持範囲を選択するために使う。
 * 利用元: VideoSettingsPanel
 * 依存: videoVolumeStore（readScope / writeScope）
 * 注意: スコープ自体は localStorage 保存（readScope/writeScope 経由）。
 */
import { useState } from 'react';
import type { VideoVolumeScope } from '../../types/video';
import { readScope, writeScope } from './videoVolumeStore';

export function useVideoVolumeScope() {
  const [scope, setScopeState] = useState<VideoVolumeScope>(() => readScope());
  const setScope = (s: VideoVolumeScope) => {
    writeScope(s);
    setScopeState(s);
  };
  return { scope, setScope };
}
