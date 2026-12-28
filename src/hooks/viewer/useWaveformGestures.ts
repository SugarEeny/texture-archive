/**
 * 責務: 波形の要素へホイール・ドラッグ・2 本指ピンチを配線し、view の更新要求（update）へ変換する
 * 利用元: WaveformDetail（拡大波形の canvas）
 * 依存: utils/waveformView（pan / zoomAt / xToTime）/ useWaveformViewport の update
 * 注意:
 *   - wheel は passive:false で addEventListener し preventDefault する（React の onWheel は passive で止められない）。
 *     ctrlKey（トラックパッドのピンチ）または縦が優勢ならズーム（ポインタ位置を固定）、横が優勢なら移動
 *   - Pointer Events。1 本 = ドラッグで移動、2 本 = ピンチ（中点を固定して拡大縮小）。
 *     ピンチの後に指が 1 本残っても、全指が離れるまでドラッグに戻さない（表示が飛ぶため）
 *   - ポインタの座標・距離は ref に持つ（表示に使わない高頻度値なので state にしない）
 *   - touch-none は呼び出し側が要素に付ける（touch-action はジェスチャの対象要素自身で効かせる）
 */
import { useEffect, useRef, type RefObject } from 'react';
import { pan, xToTime, zoomAt, type WaveformView } from '../../utils/waveformView';

/** ホイール 1 ノッチあたりの感度（deltaY px → 指数） */
const WHEEL_ZOOM_SENS = 0.002;
/** ctrlKey（ピンチ）はもともと小さい値で来るので強める */
const PINCH_WHEEL_SENS = 0.01;

interface Args {
  duration: number;
  update: (fn: (v: WaveformView) => WaveformView) => void;
}

export function useWaveformGestures(
  ref: RefObject<HTMLElement | null>,
  { duration, update }: Args
): void {
  const pointers = useRef(new Map<number, number>());
  const lastDist = useRef(0);
  const pinched = useRef(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const widthOf = () => Math.max(1, el.getBoundingClientRect().width);
    const leftOf = () => el.getBoundingClientRect().left;
    const pts = pointers.current;

    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const w = widthOf();
      if (e.ctrlKey || Math.abs(e.deltaY) >= Math.abs(e.deltaX)) {
        const sens = e.ctrlKey ? PINCH_WHEEL_SENS : WHEEL_ZOOM_SENS;
        const factor = Math.exp(-e.deltaY * sens);
        const x = e.clientX - leftOf();
        update((v) => zoomAt(v, factor, xToTime(x, v, w), duration));
      } else {
        update((v) => pan(v, (e.deltaX / w) * v.spanSec, duration));
      }
    };

    const onDown = (e: PointerEvent) => {
      pts.set(e.pointerId, e.clientX);
      el.setPointerCapture?.(e.pointerId);
      if (pts.size === 2) {
        pinched.current = true;
        const [p, q] = [...pts.values()];
        lastDist.current = Math.abs(p - q);
      }
    };

    const onMove = (e: PointerEvent) => {
      if (!pts.has(e.pointerId)) return;
      const prev = pts.get(e.pointerId) as number;
      pts.set(e.pointerId, e.clientX);
      const w = widthOf();
      if (pts.size >= 2) {
        const [p, q] = [...pts.values()];
        const dist = Math.abs(p - q);
        if (lastDist.current > 0 && dist > 0) {
          const factor = dist / lastDist.current;
          const mid = (p + q) / 2 - leftOf();
          update((v) => zoomAt(v, factor, xToTime(mid, v, w), duration));
        }
        lastDist.current = dist;
      } else if (!pinched.current) {
        const dx = e.clientX - prev;
        update((v) => pan(v, (-dx / w) * v.spanSec, duration));
      }
    };

    const onUp = (e: PointerEvent) => {
      pts.delete(e.pointerId);
      if (pts.size === 0) pinched.current = false;
      lastDist.current = 0;
    };

    el.addEventListener('wheel', onWheel, { passive: false });
    el.addEventListener('pointerdown', onDown);
    el.addEventListener('pointermove', onMove);
    el.addEventListener('pointerup', onUp);
    el.addEventListener('pointercancel', onUp);
    return () => {
      el.removeEventListener('wheel', onWheel);
      el.removeEventListener('pointerdown', onDown);
      el.removeEventListener('pointermove', onMove);
      el.removeEventListener('pointerup', onUp);
      el.removeEventListener('pointercancel', onUp);
      pts.clear();
      pinched.current = false;
    };
  }, [ref, duration, update]);
}
