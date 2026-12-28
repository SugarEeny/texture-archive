import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { ViewerZoomCluster } from './ViewerZoomCluster';
import type { ViewerZoomMode } from '../../types/viewer';

const defaultProps = {
  zoomMode: 'fit' as ViewerZoomMode,
  effectiveScalePercent: 100,
  canZoomIn: true,
  canZoomOut: false,
  onZoomIn: vi.fn(),
  onZoomOut: vi.fn(),
  onSetZoomMode: vi.fn(),
  isFullscreen: false,
  onToggleFullscreen: vi.fn()
};

describe('ViewerZoomCluster', () => {
  it('ズームパーセントを表示する', () => {
    render(<ViewerZoomCluster {...defaultProps} effectiveScalePercent={150} />);
    expect(screen.getByTitle('ズームモードを選択')).toHaveTextContent('150%');
  });

  it('isFullscreen=false のとき全画面ボタンが表示される', () => {
    render(<ViewerZoomCluster {...defaultProps} isFullscreen={false} />);
    expect(screen.getByTitle('全画面')).toBeInTheDocument();
  });

  it('isFullscreen=true のとき全画面解除ボタンが表示される', () => {
    render(<ViewerZoomCluster {...defaultProps} isFullscreen />);
    expect(screen.getByTitle('全画面解除')).toBeInTheDocument();
  });

  it('全画面ボタンクリックで onToggleFullscreen が呼ばれる', () => {
    const onToggleFullscreen = vi.fn();
    render(<ViewerZoomCluster {...defaultProps} onToggleFullscreen={onToggleFullscreen} />);
    fireEvent.click(screen.getByTitle('全画面'));
    expect(onToggleFullscreen).toHaveBeenCalledTimes(1);
  });

  it('showFullscreen=false のとき全画面ボタンが非表示になる（iOS 想定）', () => {
    render(<ViewerZoomCluster {...defaultProps} showFullscreen={false} />);
    expect(screen.queryByTitle('全画面')).toBeNull();
  });

  it('縮小ボタンクリックで onZoomOut が呼ばれる', () => {
    const onZoomOut = vi.fn();
    render(<ViewerZoomCluster {...defaultProps} canZoomOut onZoomOut={onZoomOut} />);
    fireEvent.click(screen.getByTitle('縮小'));
    expect(onZoomOut).toHaveBeenCalledTimes(1);
  });
});
