import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { VideoPipErrorOverlay } from './VideoPipErrorOverlay';

describe('VideoPipErrorOverlay', () => {
  it('error=null のとき何も描画しない', () => {
    const { container } = render(<VideoPipErrorOverlay error={null} onDismiss={vi.fn()} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('error があればメッセージを表示する', () => {
    render(<VideoPipErrorOverlay error='NotAllowedError: failed' onDismiss={vi.fn()} />);
    expect(screen.getByText(/NotAllowedError: failed/)).toBeInTheDocument();
  });

  it('閉じるボタンクリックで onDismiss が呼ばれる', () => {
    const onDismiss = vi.fn();
    render(<VideoPipErrorOverlay error='失敗' onDismiss={onDismiss} />);
    fireEvent.click(screen.getByTitle('閉じる'));
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });
});
