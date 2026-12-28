import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { useCanvasSize } from './useCanvasSize';

function Probe() {
  const { ref, size } = useCanvasSize<HTMLDivElement>();
  return (
    <div ref={ref} data-testid='p'>
      {size.width}x{size.height}@{size.dpr}
    </div>
  );
}

describe('useCanvasSize', () => {
  it('ResizeObserver が無くても初回の実寸を返す', () => {
    vi.stubGlobal('ResizeObserver', undefined);
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({
      width: 120.7,
      height: 24.2
    } as DOMRect);
    render(<Probe />);
    expect(screen.getByTestId('p').textContent).toBe('120x24@1');
    vi.unstubAllGlobals();
  });

  it('祖先の transform（モーダルの開くアニメーション）で縮んだ見た目の幅ではなく、レイアウトの幅を返す', () => {
    // getBoundingClientRect は scale(0.95) の途中の値を返すが、canvas の CSS 幅は 838px のまま。
    // 縮んだ幅で描くと区間の塗りとハンドル（% 配置）がずれる（実機で B 側が 33px ずれた）
    vi.stubGlobal('ResizeObserver', undefined);
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({
      width: 796.1,
      height: 114
    } as DOMRect);
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(838);
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(120);
    render(<Probe />);
    expect(screen.getByTestId('p').textContent).toBe('838x120@1');
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });
});
