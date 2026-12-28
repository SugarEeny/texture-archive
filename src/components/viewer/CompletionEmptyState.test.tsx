import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { CompletionEmptyState } from './CompletionEmptyState';

describe('CompletionEmptyState', () => {
  it('見出しと説明を出す', () => {
    render(<CompletionEmptyState onClose={vi.fn()} onDismiss={vi.fn()} />);
    expect(screen.getByRole('heading', { name: 'おつかれさまでした！' })).toBeInTheDocument();
    expect(screen.getByText('同じシリーズや作者の作品はまだありません。')).toBeInTheDocument();
  });

  it('「閉じる」は onDismiss、「前のページに戻る」は onClose', () => {
    const onClose = vi.fn();
    const onDismiss = vi.fn();
    render(<CompletionEmptyState onClose={onClose} onDismiss={onDismiss} />);
    fireEvent.click(screen.getByRole('button', { name: '閉じる' }));
    expect(onDismiss).toHaveBeenCalledTimes(1);
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: '前のページに戻る' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
