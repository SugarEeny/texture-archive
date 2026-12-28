import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * 責務: スマホのカード長押し中、押下から START_DELAY 経過後に active=true となり、
 *       カード拡大用の inline style（transform + 持続時間 CSS 変数 --lp-dur）を返す。
 *       拡大は CSS transition 側で GROW_MS かけて満ち、Radix の長押し（700ms）で
 *       メニューが開く頃に scale(SCALE_TARGET) へ到達する（旧プログレスの代替）。
 * 利用元: src/components/contents/ContentCard.tsx（style と pointerHandlers を <article> に適用）
 * 依存: なし（拡大の実描画は <article> の transition-transform。--lp-dur で grow を 500ms に上書き）
 * 注意: touch/pen のみ対象（mouse は無視）。スクロール/移動/指離し/メニュー open で解除。
 *       pointer ハンドラは preventDefault しない（Radix の長押し検出と composeEventHandlers で共存）。
 */

const START_DELAY_MS = 200;
const LONG_PRESS_MS = 700; // Radix ContextMenu の長押し時間に一致
const GROW_MS = LONG_PRESS_MS - START_DELAY_MS; // 拡大が満ちるまで（=500）
const MOVE_CANCEL_PX = 10;
const SCALE_TARGET = 1.05;

const ACTIVE_STYLE = {
  transform: `scale(${SCALE_TARGET})`,
  zIndex: 10,
  willChange: 'transform',
  ['--lp-dur']: `${GROW_MS}ms`
} as React.CSSProperties;

interface Point {
  x: number;
  y: number;
}

export function useLongPressScale() {
  const [active, setActive] = useState(false);
  const startTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const startPos = useRef<Point | null>(null);

  const cancel = useCallback(() => {
    if (startTimer.current) {
      clearTimeout(startTimer.current);
      startTimer.current = null;
    }
    startPos.current = null;
    setActive((prev) => (prev ? false : prev));
  }, []);

  const onPointerDown = useCallback((e: React.PointerEvent<HTMLElement>) => {
    if (e.pointerType === 'mouse') return;
    startPos.current = { x: e.clientX, y: e.clientY };
    if (startTimer.current) clearTimeout(startTimer.current);
    startTimer.current = setTimeout(() => setActive(true), START_DELAY_MS);
  }, []);

  const onPointerMove = useCallback(
    (e: React.PointerEvent<HTMLElement>) => {
      const from = startPos.current;
      if (!from) return;
      if (Math.hypot(e.clientX - from.x, e.clientY - from.y) > MOVE_CANCEL_PX) cancel();
    },
    [cancel]
  );

  useEffect(() => cancel, [cancel]);

  return {
    active,
    style: active ? ACTIVE_STYLE : undefined,
    hide: cancel,
    pointerHandlers: {
      onPointerDown,
      onPointerMove,
      onPointerUp: cancel,
      onPointerCancel: cancel
    }
  };
}
