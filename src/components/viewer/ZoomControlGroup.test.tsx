import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ZoomControlGroup } from './ZoomControlGroup';
import type { ViewerZoomMode } from '../../types/viewer';

const defaultProps = {
  zoomMode: 'fit' as ViewerZoomMode,
  effectiveScalePercent: 100,
  canZoomIn: true,
  canZoomOut: false,
  onZoomIn: vi.fn(),
  onZoomOut: vi.fn(),
  onSetZoomMode: vi.fn()
};

describe('ZoomControlGroup', () => {
  it('スケールパーセントが表示される', () => {
    render(<ZoomControlGroup {...defaultProps} effectiveScalePercent={85} />);
    expect(screen.getByText('85%')).toBeInTheDocument();
  });

  it('canZoomIn=false のとき + ボタンが disabled', () => {
    render(<ZoomControlGroup {...defaultProps} canZoomIn={false} />);
    expect(screen.getByTitle('拡大')).toBeDisabled();
  });

  it('canZoomOut=false のとき − ボタンが disabled', () => {
    render(<ZoomControlGroup {...defaultProps} canZoomOut={false} />);
    expect(screen.getByTitle('縮小')).toBeDisabled();
  });

  it('canZoomIn=true のとき + クリックで onZoomIn が呼ばれる', () => {
    const onZoomIn = vi.fn();
    render(<ZoomControlGroup {...defaultProps} canZoomIn={true} onZoomIn={onZoomIn} />);
    fireEvent.click(screen.getByTitle('拡大'));
    expect(onZoomIn).toHaveBeenCalled();
  });

  it('canZoomOut=true のとき − クリックで onZoomOut が呼ばれる', () => {
    const onZoomOut = vi.fn();
    render(<ZoomControlGroup {...defaultProps} canZoomOut={true} onZoomOut={onZoomOut} />);
    fireEvent.click(screen.getByTitle('縮小'));
    expect(onZoomOut).toHaveBeenCalled();
  });

  it('% ボタンをクリックするとモード選択肢が表示される', async () => {
    const user = userEvent.setup();
    render(<ZoomControlGroup {...defaultProps} />);
    await user.click(screen.getByTitle('ズームモードを選択'));
    expect(screen.getByText('全体表示')).toBeInTheDocument();
    expect(screen.getByText('画面幅')).toBeInTheDocument();
    expect(screen.getByText('原寸大')).toBeInTheDocument();
  });

  it('モード選択で onSetZoomMode が呼ばれる', async () => {
    const user = userEvent.setup();
    const onSetZoomMode = vi.fn();
    render(<ZoomControlGroup {...defaultProps} zoomMode='dot' onSetZoomMode={onSetZoomMode} />);
    await user.click(screen.getByTitle('ズームモードを選択'));
    await user.click(screen.getByText('全体表示'));
    expect(onSetZoomMode).toHaveBeenCalledWith('fit');
  });
});
