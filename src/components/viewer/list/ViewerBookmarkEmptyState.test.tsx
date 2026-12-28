import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ViewerBookmarkEmptyState } from './ViewerBookmarkEmptyState';

const mockLoggerError = vi.fn();
vi.mock('../../../utils/logger', () => ({
  logger: { error: (...args: unknown[]) => mockLoggerError(...args) }
}));

beforeEach(() => {
  mockLoggerError.mockClear();
});

describe('ViewerBookmarkEmptyState', () => {
  it('見出し・説明・ボタンを出す', () => {
    render(
      <ViewerBookmarkEmptyState
        description='気に入ったページを残せます'
        choiceRows={[[{ label: '今のページ（p.42）をブックマーク', run: vi.fn() }]]}
      />
    );
    expect(screen.getByText('ブックマークはまだありません')).toBeInTheDocument();
    expect(screen.getByText('気に入ったページを残せます')).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: '今のページ（p.42）をブックマーク' })
    ).toBeInTheDocument();
  });

  it('見開き: 2 つを同じ行に並べ、その下の行に「両方」を置く。全て outline', () => {
    const run = vi.fn();
    render(
      <ViewerBookmarkEmptyState
        description=''
        choiceRows={[
          [
            { label: 'p.43 をブックマーク', run },
            { label: 'p.42 をブックマーク', run }
          ],
          [{ label: '両方をブックマーク', run }]
        ]}
      />
    );
    const left = screen.getByRole('button', { name: 'p.43 をブックマーク' });
    const right = screen.getByRole('button', { name: 'p.42 をブックマーク' });
    const both = screen.getByRole('button', { name: '両方をブックマーク' });
    expect(left.parentElement).toBe(right.parentElement);
    expect(both.parentElement).not.toBe(left.parentElement);
    for (const b of [left, right, both]) expect(b).toHaveAttribute('data-variant', 'outline');
  });

  it('押すと run を呼び、実行中は全ボタンが無効・終われば戻る', async () => {
    let finish: () => void = () => {};
    const run = vi.fn(() => new Promise<void>((resolve) => (finish = resolve)));
    render(
      <ViewerBookmarkEmptyState
        description=''
        choiceRows={[
          [
            { label: 'A', run },
            { label: 'B', run: vi.fn() }
          ]
        ]}
      />
    );
    await userEvent.click(screen.getByRole('button', { name: 'A' }));
    expect(run).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('button', { name: 'A' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'B' })).toBeDisabled();
    finish();
    await waitFor(() => expect(screen.getByRole('button', { name: 'B' })).toBeEnabled());
  });

  it('失敗したら logger.error して、ボタンを押せる状態に戻す', async () => {
    const run = vi.fn().mockRejectedValue(new Error('boom'));
    render(<ViewerBookmarkEmptyState description='' choiceRows={[[{ label: 'A', run }]]} />);
    await userEvent.click(screen.getByRole('button', { name: 'A' }));
    await waitFor(() => expect(mockLoggerError).toHaveBeenCalledTimes(1));
    expect(screen.getByRole('button', { name: 'A' })).toBeEnabled();
  });
});

describe('ViewerBookmarkEmptyState（音声向け）', () => {
  it('title の差し替えと primary（主ボタン）', () => {
    render(
      <ViewerBookmarkEmptyState
        title='しおりはまだありません'
        description='聴いている場所に印を付けると、あとで同じ場所から再生できます。'
        choiceRows={[[{ label: '今の時刻（0:42）をブックマーク', run: vi.fn() }]]}
        primary
      />
    );
    expect(screen.getByText('しおりはまだありません')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '今の時刻（0:42）をブックマーク' })).toHaveAttribute(
      'data-variant',
      'default'
    );
  });

  it('choiceRows が空ならボタンを出さない（ほかの作品の再生中）', () => {
    render(
      <ViewerBookmarkEmptyState description='ほかの作品の再生中は追加できません' choiceRows={[]} />
    );
    expect(screen.queryByRole('button')).toBeNull();
  });
});
