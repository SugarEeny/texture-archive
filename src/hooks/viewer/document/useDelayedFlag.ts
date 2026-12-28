/**
 * 責務: 真偽値 active が delayMs の間だけ連続で true を保ったときに true を返す遅延ゲート。
 *       active が false へ戻ると即座に false にし、保留中タイマーは破棄する。
 * 利用元: DocumentViewerBody（レイアウト確定待ちスピナーのちらつき防止）
 * 依存: なし（setTimeout / clearTimeout のみ）
 * 注意: 温間ロード（フォントキャッシュ済み・挿絵無し）だと確定が数十msで済むため、短い区間で
 *       スピナーを点滅させないよう「継続 delayMs」を条件にする。delayMs 変更時もタイマーを張り直す。
 */
import { useEffect, useState } from 'react';

export function useDelayedFlag(active: boolean, delayMs: number): boolean {
  const [flag, setFlag] = useState(false);

  useEffect(() => {
    if (!active) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- 非アクティブ化で即座にゲートを閉じる
      setFlag(false);
      return;
    }
    const t = setTimeout(() => setFlag(true), delayMs);
    return () => clearTimeout(t);
  }, [active, delayMs]);

  return flag;
}
