import { useState, useRef, useCallback, useEffect } from 'react';

/**
 * 責務: トラック行の「長押し→横ドラッグでスクラブ→離して再生」ジェスチャを管理する。
 *       250ms 保持で scrubbing 成立。成立後の横移動で scrubFraction(0–1)を更新し、
 *       pointerup 時に onSeek(fraction) を呼ぶ。短タップは素通し（行 onClick が再開処理）。
 * 利用元: src/components/contents/TrackRow.tsx
 * 依存: なし（React のみ）
 * 注意: elRef の要素に addEventListener で直接アタッチする（React ハンドラは onPointerDown 等経由でも可だが
 *       setPointerCapture は合成イベントと相性が悪いため imperative 方式を採用）。
 *       成立前に Y 方向 > MOVE_CANCEL_PX の移動があればキャンセル（縦スクロール優先）。
 *       成立後は非パッシブ touchmove リスナで preventDefault し、touch-pan-y によるネイティブ
 *       縦スクロールを抑止する（スクラブ中に指が縦にぶれてもリストが動かないようにするため）。
 *       pointercancel（親のカードスワイプ等、外部要因によるハンドオフを含む）でも
 *       suppressClickRef を立ててから reset するため、キャンセル後の後続クリックは
 *       consumeSuppressedClick() で1回だけ抑止される（成立時の抑止と同じ経路）。
 *       長押し確立時（setPointerCapture 直後）に 'ta:rowscrubstart' を bubble 発火し、
 *       祖先の useCardVariantCarousel へ「このポインタは行のスクラブに専有された」ことを
 *       明示的に伝える。ブラウザの gotpointercapture は touch の pointerdown ごとに
 *       暗黙発火する（実際に長押しが成立したかどうかを区別できない）ため信号として使えず、
 *       アプリレベルのカスタムイベントで代替している。
 */

const LONG_PRESS_MS = 250;
const MOVE_CANCEL_PX = 10;

function clampFraction(clientX: number, rect: DOMRect | { left: number; width: number }): number {
  return Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
}

export function useRowScrub(
  elRef: React.RefObject<HTMLElement | null>,
  onSeek: (fraction: number) => void
) {
  const [scrubbing, setScrubbing] = useState(false);
  const [scrubFraction, setScrubFraction] = useState<number | null>(null);

  const scrubbingRef = useRef(false);
  const scrubFractionRef = useRef<number | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const startPosRef = useRef<{ x: number; y: number } | null>(null);
  const pointerIdRef = useRef<number | null>(null);
  const suppressClickRef = useRef(false);
  const onSeekRef = useRef(onSeek);
  useEffect(() => {
    onSeekRef.current = onSeek;
  });

  const reset = useCallback((el?: HTMLElement | null) => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    if (el && pointerIdRef.current != null) {
      try {
        el.releasePointerCapture(pointerIdRef.current);
      } catch {
        /* ignore */
      }
    }
    startPosRef.current = null;
    pointerIdRef.current = null;
    scrubbingRef.current = false;
    scrubFractionRef.current = null;
    setScrubbing(false);
    setScrubFraction(null);
  }, []);

  useEffect(() => {
    const el = elRef.current;
    if (!el) return;

    const onDown = (e: PointerEvent) => {
      if (e.button !== 0) return;
      e.stopPropagation(); // カード useLongPressScale への伝播抑止
      startPosRef.current = { x: e.clientX, y: e.clientY };
      pointerIdRef.current = e.pointerId;
      timerRef.current = setTimeout(() => {
        timerRef.current = null;
        scrubbingRef.current = true;
        setScrubbing(true);
        el.setPointerCapture(e.pointerId);
        el.dispatchEvent(
          new CustomEvent('ta:rowscrubstart', {
            bubbles: true,
            detail: { pointerId: e.pointerId }
          })
        );
        const rect = el.getBoundingClientRect();
        const f = clampFraction(e.clientX, rect);
        scrubFractionRef.current = f;
        setScrubFraction(f);
      }, LONG_PRESS_MS);
    };

    const onMove = (e: PointerEvent) => {
      const start = startPosRef.current;
      if (scrubbingRef.current) {
        const rect = el.getBoundingClientRect();
        const f = clampFraction(e.clientX, rect);
        scrubFractionRef.current = f;
        setScrubFraction(f);
        return;
      }
      if (!start) return;
      // 縦移動が閾値を超えたら長押し成立前にキャンセル（縦スクロール優先）
      if (Math.abs(e.clientY - start.y) > MOVE_CANCEL_PX) reset(el);
    };

    const onUp = (e: PointerEvent) => {
      if (scrubbingRef.current) {
        // スクラブ成立後の click は常に抑止する。
        // pointer capture のため枠外リリースでも click が行にリターゲットされ、
        // 抑止しないと onClick が再開位置でビューアを開いてしまう。
        suppressClickRef.current = true;
        if (scrubFractionRef.current != null) {
          const rect = el.getBoundingClientRect();
          // 縦方向のみチェック: 別のトラック行に移動して離した場合はシークしない。
          // 横方向は fraction を 0–1 にクランプ済みのため範囲外でも問題ない。
          const inBounds = e.clientY >= rect.top && e.clientY <= rect.bottom;
          if (inBounds) onSeekRef.current(scrubFractionRef.current);
        }
      }
      reset(el);
    };

    const onCancel = () => {
      // 外部要因（親のカードスワイプ等）でのキャンセルも、成立時と同様に後続クリックを抑止する
      suppressClickRef.current = true;
      reset(el);
    };

    const onTouchMove = (e: TouchEvent) => {
      // スクラブ成立後はネイティブ縦スクロールを止める（touch-pan-y のスクロール委譲を上書き）。
      // 成立前は素通し → 素早い縦スワイプでリストがスクロールできる。
      if (scrubbingRef.current) e.preventDefault();
    };

    el.addEventListener('pointerdown', onDown);
    el.addEventListener('pointermove', onMove);
    el.addEventListener('pointerup', onUp);
    el.addEventListener('pointercancel', onCancel);
    el.addEventListener('touchmove', onTouchMove, { passive: false });
    return () => {
      el.removeEventListener('pointerdown', onDown);
      el.removeEventListener('pointermove', onMove);
      el.removeEventListener('pointerup', onUp);
      el.removeEventListener('pointercancel', onCancel);
      el.removeEventListener('touchmove', onTouchMove);
      reset(el);
    };
  }, [elRef, reset]);

  const consumeSuppressedClick = useCallback((): boolean => {
    if (!suppressClickRef.current) return false;
    suppressClickRef.current = false;
    return true;
  }, []);

  return { scrubbing, scrubFraction, consumeSuppressedClick };
}
