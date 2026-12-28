import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { BookmarkMarkIcon } from './BookmarkMarkIcon';

describe('BookmarkMarkIcon', () => {
  it('kind=none: ドット・塗りつぶしアイコンなし', () => {
    const { container } = render(<BookmarkMarkIcon mark={{ kind: 'none' }} />);
    expect(screen.queryByTestId('bookmark-icon-filled')).not.toBeInTheDocument();
    expect(container.querySelector('[data-testid^="bookmark-dot"]')).toBeNull();
  });

  it('kind=full: 塗りつぶしアイコンが描画される', () => {
    render(<BookmarkMarkIcon mark={{ kind: 'full' }} />);
    expect(screen.getByTestId('bookmark-icon-filled')).toBeInTheDocument();
  });

  it('kind=full: ドットは表示されない', () => {
    const { container } = render(<BookmarkMarkIcon mark={{ kind: 'full' }} />);
    expect(container.querySelector('[data-testid^="bookmark-dot"]')).toBeNull();
  });

  it('kind=partial topLeft=true topRight=false: 左上ドットのみ', () => {
    render(<BookmarkMarkIcon mark={{ kind: 'partial', topLeft: true, topRight: false }} />);
    expect(screen.getByTestId('bookmark-dot-top-left')).toBeInTheDocument();
    expect(screen.queryByTestId('bookmark-dot-top-right')).not.toBeInTheDocument();
  });

  it('kind=partial topLeft=false topRight=true: 右上ドットのみ', () => {
    render(<BookmarkMarkIcon mark={{ kind: 'partial', topLeft: false, topRight: true }} />);
    expect(screen.getByTestId('bookmark-dot-top-right')).toBeInTheDocument();
    expect(screen.queryByTestId('bookmark-dot-top-left')).not.toBeInTheDocument();
  });
});
