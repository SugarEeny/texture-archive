/**
 * 責務: シークバー（Radix Slider）のスクラブ表示を安全に扱うハンドラ一式を返す。
 *       ドラッグ中はスライダー位置を指に追従させ（scrubSec）、離した時だけ seek する。
 * 利用元: AudioTransportBar / MiniPlayer
 * 依存: Radix Slider の props 形状 / seek 実装側（useVideoController）の currentTime 楽観更新
 * 注意: キーボード操作時の onValueCommit と onValueChange の順は Radix の版で変わる
 *       （react-slider 1.6 までは commit が先、1.7 からは change が先）。commit が先の版では
 *       change で無条件に scrub をセットすると commit のクリアを上書きして表示が凍結するため、
 *       scrub のセットはポインタドラッグ中（onPointerDown〜onPointerUp）に限定する。
 *       キーボード操作は commit で即 seek されるためスクラブ表示は不要。
 *       ポインタ操作の commit は Radix がユーザー onPointerUp の後に compose するため順序安全。
 *       commit 直後の表示は scrubSec を捨てて currentTime に戻るため、seek 実装が要素へ書くだけで
 *       state を進めないとシークバーが往復する（useVideoController が同一イベント内で楽観更新する）。
 */
import { useRef, useState } from 'react';

export interface SeekScrubHandlers {
  /** ドラッグ中のスクラブ位置（秒）。非ドラッグ時は null（currentTime を表示する） */
  scrubSec: number | null;
  onPointerDown: () => void;
  onPointerUp: () => void;
  onValueChange: (values: number[]) => void;
  onValueCommit: (values: number[]) => void;
}

export function useSeekScrub(seek: (sec: number) => void): SeekScrubHandlers {
  const [scrubSec, setScrubSec] = useState<number | null>(null);
  const draggingRef = useRef(false);

  return {
    scrubSec,
    onPointerDown: () => {
      draggingRef.current = true;
    },
    onPointerUp: () => {
      draggingRef.current = false;
    },
    onValueChange: ([v]: number[]) => {
      if (draggingRef.current) setScrubSec(v);
    },
    onValueCommit: ([v]: number[]) => {
      seek(v);
      setScrubSec(null);
    }
  };
}
