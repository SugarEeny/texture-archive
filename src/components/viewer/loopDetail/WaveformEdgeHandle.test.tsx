import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { WaveformEdgeHandle } from './WaveformEdgeHandle';

const view = { startSec: 0, spanSec: 10 };

const onParent = vi.fn();

function setup(props: Partial<React.ComponentProps<typeof WaveformEdgeHandle>> = {}) {
  // ハンドルの親（波形の領域）は左 0・幅 100px
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({
    left: 0,
    width: 100
  } as DOMRect);
  onParent.mockClear();
  const onDraftChange = vi.fn();
  render(
    <div onPointerDown={onParent}>
      <WaveformEdgeHandle
        edge='b'
        view={view}
        widthPx={100}
        duration={60}
        draft={{ a: 2, b: 6 }}
        onDraftChange={onDraftChange}
        {...props}
      />
    </div>
  );
  return {
    handle: screen.queryByTestId(`waveform-handle-${props.edge ?? 'b'}`) as HTMLElement,
    onDraftChange
  };
}

describe('WaveformEdgeHandle', () => {
  it('端の位置に置き、aria-label を付ける', () => {
    const { handle } = setup();
    expect(handle.style.left).toBe('60px');
    expect(handle.getAttribute('aria-label')).toContain('B 端');
  });

  it('表示範囲の外なら描かない', () => {
    setup({ draft: { a: 2, b: 30 } });
    expect(screen.queryByTestId('waveform-handle-b')).toBeNull();
  });

  it('ドラッグで端を動かす', () => {
    const { handle, onDraftChange } = setup();
    fireEvent.pointerDown(handle, { pointerId: 1, clientX: 60 });
    fireEvent.pointerMove(handle, { pointerId: 1, clientX: 80 });
    expect(onDraftChange).toHaveBeenLastCalledWith({ a: 2, b: 8 });
    fireEvent.pointerUp(handle, { pointerId: 1 });
    fireEvent.pointerMove(handle, { pointerId: 1, clientX: 90 });
    expect(onDraftChange).toHaveBeenCalledTimes(1);
  });

  it('A を B の先へ引いても入れ替わらず最小間隔で止まる', () => {
    const { handle, onDraftChange } = setup({ edge: 'a' });
    fireEvent.pointerDown(handle, { pointerId: 1, clientX: 20 });
    fireEvent.pointerMove(handle, { pointerId: 1, clientX: 95 });
    const next = onDraftChange.mock.calls.at(-1)?.[0];
    expect(next.b).toBe(6);
    expect(next.a).toBeLessThan(6);
  });

  it('fps があればコマ頭へ吸着する', () => {
    const { handle, onDraftChange } = setup({ fps: 10 });
    fireEvent.pointerDown(handle, { pointerId: 1, clientX: 60 });
    fireEvent.pointerMove(handle, { pointerId: 1, clientX: 73 });
    expect(onDraftChange).toHaveBeenLastCalledWith({ a: 2, b: 7.3 });
  });

  it('pointerdown を親へ伝えない', () => {
    const { handle } = setup();
    fireEvent.pointerDown(handle, { pointerId: 1, clientX: 60 });
    expect(onParent).not.toHaveBeenCalled();
  });
});
