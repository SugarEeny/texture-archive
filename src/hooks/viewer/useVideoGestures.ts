/**
 * 責務: 動画面のタップ操作。シングルタップでバー開閉、左右1/3のダブルタップで ±10 秒シーク。
 * 利用元: useVideoViewerOrchestrator（→ VideoViewerBody の <video>）
 * 依存: resolveTapSeek（純粋関数）, isPrimaryPointer
 * 注意: マウスは遅延なく単発でバー開閉。タッチのみダブルタップ判定（誤シーク防止に遅延）。
 *       ドラッグ/長押しはタップ扱いしない。ハンドラは ref 経由で最新を参照。
 *       マウスの右クリック/中クリック（非プライマリボタン）はバー開閉を行わない。
 */
import { useEffect, useRef } from 'react';
import type { RefObject } from 'react';
import { resolveTapSeek } from '../../utils/videoInput';
import { isPrimaryPointer } from './viewerPointerButton';
import { toLocalPoint } from './viewerRotation';
import type { ViewerRotation } from './viewerRotation';

const DOUBLE_MS = 280;
const MOVE_TOL = 12;

interface Handlers {
  onSingleTap: () => void;
  onSeek: (dir: -1 | 1) => void;
}

export function useVideoGestures(
  ref: RefObject<HTMLElement | null>,
  handlers: Handlers,
  rotation: ViewerRotation = 0
): void {
  const latest = useRef(handlers);
  const rotationRef = useRef(rotation);
  useEffect(() => {
    latest.current = handlers;
    rotationRef.current = rotation;
  });

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let downX = 0;
    let downY = 0;
    let downT = 0;
    let lastTapT = 0;
    let timer = 0;

    const onDown = (e: PointerEvent) => {
      downX = e.clientX;
      downY = e.clientY;
      downT = Date.now();
    };
    const onUp = (e: PointerEvent) => {
      if (e.pointerType === 'mouse' && !isPrimaryPointer(e.button)) return;
      if (Math.hypot(e.clientX - downX, e.clientY - downY) > MOVE_TOL || Date.now() - downT > 500)
        return;
      if (e.pointerType === 'mouse') return latest.current.onSingleTap();
      const rect = el.getBoundingClientRect();
      const now = Date.now();
      if (now - lastTapT < DOUBLE_MS) {
        window.clearTimeout(timer);
        lastTapT = 0;
        // rotation=90 では要素ローカル x (= sy) でシーク方向を判定する
        const local = toLocalPoint(e.clientX, e.clientY, rect, rotationRef.current);
        const dir = resolveTapSeek(local.x, local.width);
        if (dir !== 0) latest.current.onSeek(dir);
        else latest.current.onSingleTap();
        return;
      }
      lastTapT = now;
      timer = window.setTimeout(() => latest.current.onSingleTap(), DOUBLE_MS);
    };
    el.addEventListener('pointerdown', onDown);
    el.addEventListener('pointerup', onUp);
    return () => {
      el.removeEventListener('pointerdown', onDown);
      el.removeEventListener('pointerup', onUp);
      window.clearTimeout(timer);
    };
  }, [ref]);
}
