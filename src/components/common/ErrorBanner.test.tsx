import { render, screen, fireEvent, act } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import { ErrorBanner } from './ErrorBanner';

describe('ErrorBanner', () => {
  it('error が null のとき、メッセージが表示されない', () => {
    render(<ErrorBanner error={null} onDismiss={vi.fn()} />);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('error があるとき、メッセージが表示される', () => {
    render(<ErrorBanner error='タイトルは必須です' onDismiss={vi.fn()} />);
    expect(screen.getByRole('alert')).toBeInTheDocument();
    expect(screen.getByText('タイトルは必須です')).toBeInTheDocument();
  });

  it('× ボタンをクリックすると onDismiss が呼ばれる', () => {
    const onDismiss = vi.fn();
    render(<ErrorBanner error='エラー' onDismiss={onDismiss} />);
    fireEvent.click(screen.getByRole('button', { name: /閉じる/i }));
    expect(onDismiss).toHaveBeenCalledOnce();
  });

  it('error が null になってもアニメーション中はメッセージが残る', async () => {
    vi.useFakeTimers();
    const { rerender } = render(<ErrorBanner error='エラー' onDismiss={vi.fn()} />);
    expect(screen.getByText('エラー')).toBeInTheDocument();

    rerender(<ErrorBanner error={null} onDismiss={vi.fn()} />);
    // タイマー完了前はまだ表示されている
    expect(screen.getByText('エラー')).toBeInTheDocument();

    // タイマー完了後は消える
    await act(async () => {
      vi.runAllTimers();
    });
    expect(screen.queryByText('エラー')).not.toBeInTheDocument();
    vi.useRealTimers();
  });

  it('action を渡すと操作ボタンが出て、押すと onClick が呼ばれる', () => {
    const onClick = vi.fn();
    render(
      <ErrorBanner error='エラー' onDismiss={vi.fn()} action={{ label: '切り替える', onClick }} />
    );
    fireEvent.click(screen.getByRole('button', { name: '切り替える' }));
    expect(onClick).toHaveBeenCalledOnce();
  });
});
