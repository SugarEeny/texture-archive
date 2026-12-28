import { describe, it, expect, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ArticleSaveFailedDialog } from './ArticleSaveFailedDialog';

function setup(over: Partial<React.ComponentProps<typeof ArticleSaveFailedDialog>> = {}) {
  const props = {
    open: true,
    failures: [
      { key: 'a', heading: '記事A', message: 'body は必須です' },
      { key: 'b', heading: '記事B', message: 'サーバーエラー' }
    ],
    retrying: false,
    onRetry: vi.fn(),
    onSkip: vi.fn(),
    ...over
  };
  render(<ArticleSaveFailedDialog {...props} />);
  return props;
}

describe('ArticleSaveFailedDialog', () => {
  it('件数と、記事の見出しとサーバーの文言を出す', () => {
    setup();
    expect(
      screen.getByText('作品は作成しましたが、記事 2 件を保存できませんでした')
    ).toBeInTheDocument();
    expect(screen.getByText('記事A')).toBeInTheDocument();
    expect(screen.getByText(/body は必須です/)).toBeInTheDocument();
  });

  it('「もう一度保存」「記事を保存せず続ける」がそれぞれのコールバックを呼ぶ', async () => {
    const p = setup();
    await userEvent.click(screen.getByRole('button', { name: 'もう一度保存' }));
    await userEvent.click(screen.getByRole('button', { name: '記事を保存せず続ける' }));
    expect(p.onRetry).toHaveBeenCalledTimes(1);
    expect(p.onSkip).toHaveBeenCalledTimes(1);
  });

  it('再試行中は両方のボタンが無効', () => {
    setup({ retrying: true });
    expect(screen.getByRole('button', { name: '保存中...' })).toBeDisabled();
    expect(screen.getByRole('button', { name: '記事を保存せず続ける' })).toBeDisabled();
  });

  it('Esc や背景クリックでは閉じず、どのコールバックも呼ばれない', async () => {
    const p = setup();
    await userEvent.keyboard('{Escape}');
    fireEvent.pointerDown(document.body);
    fireEvent.click(document.body);
    expect(screen.getByRole('alertdialog')).toBeInTheDocument();
    expect(p.onSkip).not.toHaveBeenCalled();
    expect(p.onRetry).not.toHaveBeenCalled();
  });
});
