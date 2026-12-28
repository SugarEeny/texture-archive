import { render, screen, fireEvent, act } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import { SuccessBanner } from './SuccessBanner';

describe('SuccessBanner', () => {
  it('message が null のとき、メッセージが表示されない', () => {
    render(<SuccessBanner message={null} onDismiss={vi.fn()} />);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('message があるとき、メッセージが表示される', () => {
    render(<SuccessBanner message='「テスト」をキューに追加しました' onDismiss={vi.fn()} />);
    expect(screen.getByRole('alert')).toBeInTheDocument();
    expect(screen.getByText('「テスト」をキューに追加しました')).toBeInTheDocument();
  });

  it('× ボタンをクリックすると onDismiss が呼ばれる', () => {
    const onDismiss = vi.fn();
    render(<SuccessBanner message='キューに追加されました' onDismiss={onDismiss} />);
    fireEvent.click(screen.getByRole('button', { name: /閉じる/i }));
    expect(onDismiss).toHaveBeenCalledOnce();
  });

  it('message が null になってもアニメーション中はメッセージが残る', async () => {
    vi.useFakeTimers();
    const { rerender } = render(
      <SuccessBanner message='キューに追加されました' onDismiss={vi.fn()} />
    );
    expect(screen.getByText('キューに追加されました')).toBeInTheDocument();

    rerender(<SuccessBanner message={null} onDismiss={vi.fn()} />);
    // タイマー完了前はまだ表示されている
    expect(screen.getByText('キューに追加されました')).toBeInTheDocument();

    // タイマー完了後は消える
    await act(async () => {
      vi.runAllTimers();
    });
    expect(screen.queryByText('キューに追加されました')).not.toBeInTheDocument();
    vi.useRealTimers();
  });
});
