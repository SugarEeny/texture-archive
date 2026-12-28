/**
 * 責務: 波形の表示範囲（view）を持ち、更新を requestAnimationFrame で 1 フレーム 1 回にまとめる
 * 利用元: 区間の詳細調整モーダル（WaveformDetail / WaveformMinimap / WaveformToolbar / useWaveformGestures）
 * 依存: utils/waveformView（clampView / zoomAt / pan / fitAll / fitRange / sliderToSpan）
 * 注意:
 *   - 最新の要求値は ref（latest）に持ち、update(fn) は常に ref を起点に計算する。
 *     ホイールやドラッグが 1 フレームに何度来ても取りこぼさず、state への反映は rAF で 1 回
 *   - 反映待ちの間も latest が正なので、ジェスチャ側は view を props で受けず update だけ使う
 *   - アンマウントで rAF を取り消す。duration が変わっても view は clamp し直さない（呼び出し側が key で作り直す）
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  clampView,
  fitAll,
  fitRange,
  pan,
  sliderToSpan,
  zoomAt,
  type WaveformView
} from '../../utils/waveformView';

/** ボタンの 1 回あたりの拡大縮小の倍率 */
export const ZOOM_STEP = 1.5;

export interface WaveformViewport {
  view: WaveformView;
  /** 最新の要求に対する更新。rAF で 1 フレームにまとめて反映する */
  update: (fn: (v: WaveformView) => WaveformView) => void;
  setView: (v: WaveformView) => void;
  panBy: (deltaSec: number) => void;
  /** 表示の中央を保って factor 倍にする */
  zoomCenter: (factor: number) => void;
  /** スライダー値（0 = 全体 / 1 = 最大拡大）で表示幅を決める（中央を保つ） */
  setSlider: (s: number) => void;
  showAll: () => void;
  showRange: (a: number, b: number) => void;
  /** 時刻 t を表示の中央へ */
  centerOn: (t: number) => void;
}

export function useWaveformViewport(duration: number, initial?: WaveformView): WaveformViewport {
  const [view, setViewState] = useState<WaveformView>(() => initial ?? fitAll(duration));
  const latest = useRef(view);
  const raf = useRef<number | null>(null);

  const update = useCallback((fn: (v: WaveformView) => WaveformView) => {
    latest.current = fn(latest.current);
    if (raf.current !== null) return;
    raf.current = requestAnimationFrame(() => {
      raf.current = null;
      setViewState(latest.current);
    });
  }, []);

  useEffect(
    () => () => {
      if (raf.current !== null) cancelAnimationFrame(raf.current);
    },
    []
  );

  const setView = useCallback((v: WaveformView) => update(() => v), [update]);
  const panBy = useCallback((d: number) => update((v) => pan(v, d, duration)), [update, duration]);
  const zoomCenter = useCallback(
    (factor: number) => update((v) => zoomAt(v, factor, v.startSec + v.spanSec / 2, duration)),
    [update, duration]
  );
  const setSlider = useCallback(
    (s: number) =>
      update((v) => {
        const span = sliderToSpan(s, duration);
        const center = v.startSec + v.spanSec / 2;
        return clampView({ startSec: center - span / 2, spanSec: span }, duration);
      }),
    [update, duration]
  );
  const showAll = useCallback(() => update(() => fitAll(duration)), [update, duration]);
  const showRange = useCallback(
    (a: number, b: number) => update(() => fitRange(a, b, duration)),
    [update, duration]
  );
  const centerOn = useCallback(
    (t: number) =>
      update((v) => clampView({ startSec: t - v.spanSec / 2, spanSec: v.spanSec }, duration)),
    [update, duration]
  );

  return { view, update, setView, panBy, zoomCenter, setSlider, showAll, showRange, centerOn };
}
