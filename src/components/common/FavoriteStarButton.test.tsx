import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { FavoriteStarButton } from './FavoriteStarButton';

describe('FavoriteStarButton', () => {
  it('お気に入り状態を aria-pressed とラベルで表す', () => {
    const { rerender } = render(<FavoriteStarButton isFavorite={false} onToggle={vi.fn()} />);
    const button = screen.getByRole('button', { name: 'お気に入りに追加' });
    expect(button).toHaveAttribute('aria-pressed', 'false');

    rerender(<FavoriteStarButton isFavorite onToggle={vi.fn()} />);
    expect(screen.getByRole('button', { name: 'お気に入りを解除' })).toHaveAttribute(
      'aria-pressed',
      'true'
    );
  });

  it('クリックで反転後の値を渡す', async () => {
    const onToggle = vi.fn();
    render(<FavoriteStarButton isFavorite={false} onToggle={onToggle} />);

    await userEvent.click(screen.getByRole('button'));

    expect(onToggle).toHaveBeenCalledWith(true);
  });

  it('お気に入り済みならクリックで false を渡す', async () => {
    const onToggle = vi.fn();
    render(<FavoriteStarButton isFavorite onToggle={onToggle} />);

    await userEvent.click(screen.getByRole('button'));

    expect(onToggle).toHaveBeenCalledWith(false);
  });

  // PeopleCard / PeopleGalleryCard は div role='button' で、クリックもキー操作も親が拾って
  // 詳細ページへ遷移する。星は「遷移せず切り替えだけ」でなければならない
  describe('親カードへの伝播', () => {
    const renderInCard = (onToggle: () => void, onCardActivate: () => void) =>
      render(
        // PeopleCard / PeopleGalleryCard と同じ形（本物の button を入れ子にできないため div role='button'）
        <div
          role='button'
          tabIndex={0}
          onClick={onCardActivate}
          onKeyDown={(e) => {
            if (e.key !== 'Enter' && e.key !== ' ') return;
            e.preventDefault();
            onCardActivate();
          }}
        >
          <FavoriteStarButton isFavorite={false} onToggle={onToggle} />
        </div>
      );

    it('クリックが親へ伝播しない', async () => {
      const onToggle = vi.fn();
      const onCardActivate = vi.fn();
      renderInCard(onToggle, onCardActivate);

      await userEvent.click(screen.getByRole('button', { name: 'お気に入りに追加' }));

      expect(onToggle).toHaveBeenCalledTimes(1);
      expect(onCardActivate).not.toHaveBeenCalled();
    });

    it('Enter キーが親へ伝播しない', async () => {
      const onToggle = vi.fn();
      const onCardActivate = vi.fn();
      renderInCard(onToggle, onCardActivate);

      screen.getByRole('button', { name: 'お気に入りに追加' }).focus();
      await userEvent.keyboard('{Enter}');

      expect(onToggle).toHaveBeenCalledTimes(1);
      expect(onCardActivate).not.toHaveBeenCalled();
    });

    it('Space キーが親へ伝播しない', async () => {
      const onToggle = vi.fn();
      const onCardActivate = vi.fn();
      renderInCard(onToggle, onCardActivate);

      screen.getByRole('button', { name: 'お気に入りに追加' }).focus();
      await userEvent.keyboard(' ');

      expect(onToggle).toHaveBeenCalledTimes(1);
      expect(onCardActivate).not.toHaveBeenCalled();
    });
  });
});
