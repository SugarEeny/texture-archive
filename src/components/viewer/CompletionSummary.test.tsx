import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { CompletionSummary } from './CompletionSummary';
import { CompletionActions } from './CompletionActions';

const base = {
  title: '作品名',
  thumbnailUrl: null,
  contentTypeId: 'manga',
  pagesLabel: '全24ページ'
};

describe('CompletionSummary', () => {
  it('題・「読了」・ページ数を出す', () => {
    render(<CompletionSummary {...base} />);
    expect(screen.getByRole('heading', { name: '作品名' })).toBeInTheDocument();
    expect(screen.getByText('読了')).toBeInTheDocument();
    expect(screen.getByText('全24ページ')).toBeInTheDocument();
  });

  it('pagesLabel が null なら副題を出さない', () => {
    render(<CompletionSummary {...base} pagesLabel={null} />);
    expect(screen.queryByText(/ページ/)).not.toBeInTheDocument();
  });

  it('満タンの読了帯を出す', () => {
    render(<CompletionSummary {...base} />);
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '100');
  });

  it('children を描く', () => {
    render(
      <CompletionSummary {...base}>
        <span>操作列</span>
      </CompletionSummary>
    );
    expect(screen.getByText('操作列')).toBeInTheDocument();
  });
});

describe('CompletionActions', () => {
  it('2 ボタンがそれぞれのハンドラを呼ぶ', () => {
    const onClose = vi.fn();
    const onDismiss = vi.fn();
    render(<CompletionActions onClose={onClose} onDismiss={onDismiss} />);
    fireEvent.click(screen.getByRole('button', { name: '前のページに戻る' }));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onDismiss).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: '閉じる' }));
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });
});
