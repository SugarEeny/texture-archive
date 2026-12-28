import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { PullToRefreshIndicator } from './PullToRefreshIndicator';

describe('PullToRefreshIndicator', () => {
  it('idle は何も描かない', () => {
    const { container } = render(<PullToRefreshIndicator phase='idle' />);
    expect(container).toBeEmptyDOMElement();
  });

  it('pulling は「引っ張って更新」を補助色で出す', () => {
    const { container } = render(<PullToRefreshIndicator phase='pulling' />);
    expect(screen.getByText('引っ張って更新')).toBeInTheDocument();
    expect(container.querySelector('.text-muted-foreground')).not.toBeNull();
    expect(container.querySelector('[aria-live="polite"]')).not.toBeNull();
  });

  it('armed は「離すと更新」を前景色で出す', () => {
    const { container } = render(<PullToRefreshIndicator phase='armed' />);
    expect(screen.getByText('離すと更新')).toBeInTheDocument();
    expect(container.querySelector('.text-foreground')).not.toBeNull();
  });

  it('refreshing は「更新中…」と読み込み中の表示', () => {
    const { container } = render(<PullToRefreshIndicator phase='refreshing' />);
    expect(screen.getByText('更新中…')).toBeInTheDocument();
    expect(container.querySelector('[data-slot="brand-spinner"]')).toHaveClass('text-primary');
  });

  it('blocked は Info アイコンと blockedMessage を補助色・折り返しなしで出す', () => {
    const { container } = render(
      <PullToRefreshIndicator phase='blocked' blockedMessage='アップロード中のため更新しません' />
    );
    const text = screen.getByText('アップロード中のため更新しません');
    expect(text).toBeInTheDocument();
    expect(text.className).toContain('whitespace-nowrap');
    expect(container.querySelector('.text-muted-foreground')).not.toBeNull();
    expect(container.querySelector('svg')).not.toBeNull();
    expect(screen.queryByText('引っ張って更新')).toBeNull();
  });
});
