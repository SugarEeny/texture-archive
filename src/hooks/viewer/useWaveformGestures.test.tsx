import { createEvent, fireEvent, render } from '@testing-library/react';
import { useRef } from 'react';
import { describe, expect, it, vi } from 'vitest';
import type { WaveformView } from '@/utils/waveformView';
import { useWaveformGestures } from './useWaveformGestures';

function Harness({ update }: { update: (fn: (v: WaveformView) => WaveformView) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useWaveformGestures(ref, { duration: 100, update });
  return <div ref={ref} data-testid='el' />;
}

/** update に渡された関数を view へ順に適用した結果 */
function run(update: ReturnType<typeof vi.fn>, view: WaveformView): WaveformView {
  return update.mock.calls.reduce((v, [fn]) => fn(v), view);
}

function setup() {
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({
    left: 0,
    width: 100
  } as DOMRect);
  const update = vi.fn();
  const { getByTestId } = render(<Harness update={update} />);
  return { el: getByTestId('el'), update };
}

const V: WaveformView = { startSec: 40, spanSec: 20 };

describe('useWaveformGestures', () => {
  it('縦ホイールはズームし、既定動作を止める', () => {
    const { el, update } = setup();
    const ev = createEvent.wheel(el, { deltaY: -200, clientX: 50 });
    fireEvent(el, ev);
    expect(ev.defaultPrevented).toBe(true);
    const next = run(update, V);
    expect(next.spanSec).toBeLessThan(V.spanSec);
    // ポインタ位置（中央 = 50 秒）は動かない
    expect(next.startSec + next.spanSec / 2).toBeCloseTo(50);
  });

  it('横ホイールは移動する', () => {
    const { el, update } = setup();
    fireEvent.wheel(el, { deltaX: 10, deltaY: 0 });
    const next = run(update, V);
    expect(next.spanSec).toBe(20);
    expect(next.startSec).toBeCloseTo(42);
  });

  it('ドラッグで移動する（右へ引くと過去側へ）', () => {
    const { el, update } = setup();
    fireEvent.pointerDown(el, { pointerId: 1, clientX: 50 });
    fireEvent.pointerMove(el, { pointerId: 1, clientX: 60 });
    expect(run(update, V).startSec).toBeCloseTo(38);
  });

  it('2 本指ピンチで拡大し、指が 1 本残ってもドラッグに戻らない', () => {
    const { el, update } = setup();
    fireEvent.pointerDown(el, { pointerId: 1, clientX: 40 });
    fireEvent.pointerDown(el, { pointerId: 2, clientX: 60 });
    fireEvent.pointerMove(el, { pointerId: 2, clientX: 80 });
    const next = run(update, V);
    expect(next.spanSec).toBeCloseTo(10);
    fireEvent.pointerUp(el, { pointerId: 2 });
    const calls = update.mock.calls.length;
    fireEvent.pointerMove(el, { pointerId: 1, clientX: 70 });
    expect(update.mock.calls.length).toBe(calls);
    // 全指が離れたら次のドラッグは効く
    fireEvent.pointerUp(el, { pointerId: 1 });
    fireEvent.pointerDown(el, { pointerId: 3, clientX: 10 });
    fireEvent.pointerMove(el, { pointerId: 3, clientX: 20 });
    expect(update.mock.calls.length).toBeGreaterThan(calls);
  });
});
