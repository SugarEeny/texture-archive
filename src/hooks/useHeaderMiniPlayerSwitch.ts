import { useState } from 'react';
import { useMiniPlayerMode, useMiniPlayerPrefersMini } from './useMiniPlayerState';

export interface HeaderMiniPlayerSwitch {
  /** 再生中のミニプレイヤーの種別。何も再生していなければ null（切り替えボタンも出さない） */
  mode: 'audio' | 'video' | null;
  /** ヘッダーにミニプレイヤーを出すか（出さない側は検索欄やパンくず） */
  showMini: boolean;
  toggle: () => void;
}

/**
 * SP ヘッダーの 1 枠を「ミニプレイヤー ⇄ 他の中身」で切り替える状態。
 *
 * 音声の再生中と「音声のみ」モードはミニプレイヤーを既定にし、動画の PiP は別窓に操作子があるので
 * 他の中身を既定にする。手動の切り替えは再生対象（mode）が変わったら捨てる
 * （前回「隠す」を選んだ状態が別の再生を始めた時まで残らないようにする）。
 * 状態は呼び出し側ごとに独立（/contents の検索欄と他ページのパンくずで共有しない）
 */
export function useHeaderMiniPlayerSwitch(): HeaderMiniPlayerSwitch {
  const mode = useMiniPlayerMode();
  const prefersMini = useMiniPlayerPrefersMini();
  const [override, setOverride] = useState<boolean | null>(null);

  const [prevMode, setPrevMode] = useState(mode);
  if (prevMode !== mode) {
    setPrevMode(mode);
    setOverride(null);
  }

  const showMini = mode != null && (override ?? prefersMini);
  const toggle = () => setOverride(!showMini);

  return { mode, showMini, toggle };
}
