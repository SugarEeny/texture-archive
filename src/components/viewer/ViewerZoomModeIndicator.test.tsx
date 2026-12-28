import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { ViewerZoomModeIndicator } from './ViewerZoomModeIndicator';

describe('ViewerZoomModeIndicator', () => {
  it('visible=false のとき何も描画しない', () => {
    const { container } = render(<ViewerZoomModeIndicator mode='fit' visible={false} />);
    expect(container.firstChild).toBeNull();
  });

  it('fit モードで「全体表示」を表示', () => {
    render(<ViewerZoomModeIndicator mode='fit' visible={true} />);
    expect(screen.getByText('全体表示')).toBeInTheDocument();
  });

  it('fit-width モードで「画面幅」を表示', () => {
    render(<ViewerZoomModeIndicator mode='fit-width' visible={true} />);
    expect(screen.getByText('画面幅')).toBeInTheDocument();
  });

  it('dot モードで「原寸大」を表示', () => {
    render(<ViewerZoomModeIndicator mode='dot' visible={true} />);
    expect(screen.getByText('原寸大')).toBeInTheDocument();
  });

  it('custom モードで「任意」を表示', () => {
    render(<ViewerZoomModeIndicator mode='custom' visible={true} />);
    expect(screen.getByText('任意')).toBeInTheDocument();
  });
});
