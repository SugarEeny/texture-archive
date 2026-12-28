import { render, screen, fireEvent } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { DEFAULT_DOCUMENT_VIEWER_SETTINGS } from '../../../utils/document/viewerSettings';
import { DocumentControlsCluster } from './DocumentControlsCluster';

const defaultProps = {
  settings: DEFAULT_DOCUMENT_VIEWER_SETTINGS,
  onChange: vi.fn(),
  fullscreen: { supported: true, isFullscreen: false, toggle: vi.fn() }
};

describe('DocumentControlsCluster', () => {
  it('文字サイズ操作を含む', () => {
    render(<DocumentControlsCluster {...defaultProps} />);
    expect(screen.getByText('17px')).toBeInTheDocument();
  });

  it('縦横書きトグルで writingMode を反転する', () => {
    const onChange = vi.fn();
    render(<DocumentControlsCluster {...defaultProps} onChange={onChange} />);
    fireEvent.click(screen.getByTitle('縦書きにする'));
    expect(onChange).toHaveBeenCalledWith({ writingMode: 'vertical' });
  });

  it('縦書き中は横書きに戻すトグルになる', () => {
    const onChange = vi.fn();
    render(
      <DocumentControlsCluster
        {...defaultProps}
        settings={{ ...DEFAULT_DOCUMENT_VIEWER_SETTINGS, writingMode: 'vertical' }}
        onChange={onChange}
      />
    );
    fireEvent.click(screen.getByTitle('横書きにする'));
    expect(onChange).toHaveBeenCalledWith({ writingMode: 'horizontal' });
  });

  it('テーマは 白 → セピア → 黒 → 白 と巡回する', () => {
    const onChange = vi.fn();
    const { rerender } = render(<DocumentControlsCluster {...defaultProps} onChange={onChange} />);
    fireEvent.click(screen.getByTitle('テーマ切替（現在: 白）'));
    expect(onChange).toHaveBeenCalledWith({ theme: 'sepia' });

    rerender(
      <DocumentControlsCluster
        {...defaultProps}
        settings={{ ...DEFAULT_DOCUMENT_VIEWER_SETTINGS, theme: 'sepia' }}
        onChange={onChange}
      />
    );
    fireEvent.click(screen.getByTitle('テーマ切替（現在: セピア）'));
    expect(onChange).toHaveBeenCalledWith({ theme: 'dark' });

    rerender(
      <DocumentControlsCluster
        {...defaultProps}
        settings={{ ...DEFAULT_DOCUMENT_VIEWER_SETTINGS, theme: 'dark' }}
        onChange={onChange}
      />
    );
    fireEvent.click(screen.getByTitle('テーマ切替（現在: 黒）'));
    expect(onChange).toHaveBeenCalledWith({ theme: 'light' });
  });

  it('全画面ボタンで toggle を呼ぶ', () => {
    const toggle = vi.fn();
    render(
      <DocumentControlsCluster
        {...defaultProps}
        fullscreen={{ supported: true, isFullscreen: false, toggle }}
      />
    );
    fireEvent.click(screen.getByTitle('全画面'));
    expect(toggle).toHaveBeenCalled();
  });

  it('Fullscreen API 非対応環境では全画面ボタンを出さない', () => {
    render(
      <DocumentControlsCluster
        {...defaultProps}
        fullscreen={{ supported: false, isFullscreen: false, toggle: vi.fn() }}
      />
    );
    expect(screen.queryByTitle('全画面')).not.toBeInTheDocument();
  });
});
