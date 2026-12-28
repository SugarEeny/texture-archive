/**
 * 責務: 音量の維持スコープ（端末ローカル）の読み書き。設定画面から維持範囲を選択するために使う。
 * 利用元: AudioSettingsPanel
 * 依存: audioVolumeStore（readScope / writeScope）
 * 注意: スコープ自体は localStorage 保存（readScope/writeScope 経由）。
 */
import { useState } from 'react';
import { readScope, writeScope, type AudioVolumeScope } from './audioVolumeStore';

export function useAudioVolumeScope() {
  const [scope, setScopeState] = useState<AudioVolumeScope>(() => readScope());
  const setScope = (s: AudioVolumeScope) => {
    writeScope(s);
    setScopeState(s);
  };
  return { scope, setScope };
}
