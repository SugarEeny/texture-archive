import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AudioBookmarkFilterBar } from './AudioBookmarkFilterBar';

const counts = { all: 5, track: 3, position: 2 };

describe('AudioBookmarkFilterBar', () => {
  it('すべて / 曲のブックマーク（アイコン）/ 位置・区間 に件数を出し、選択中は aria-pressed', () => {
    render(<AudioBookmarkFilterBar counts={counts} value='track' onChange={vi.fn()} />);
    expect(screen.getByRole('button', { name: 'すべて 5' })).toHaveAttribute(
      'aria-pressed',
      'false'
    );
    const track = screen.getByRole('button', { name: '曲のブックマーク 3' });
    expect(track).toHaveAttribute('aria-pressed', 'true');
    expect(track).toHaveAttribute('title', '曲のブックマーク');
    expect(track).not.toHaveTextContent('曲全体');
    expect(screen.getByRole('button', { name: '位置・区間 2' })).toBeInTheDocument();
  });

  it('押すと onChange に絞り込みの種類を渡す', async () => {
    const onChange = vi.fn();
    render(<AudioBookmarkFilterBar counts={counts} value='all' onChange={onChange} />);
    await userEvent.click(screen.getByRole('button', { name: '曲のブックマーク 3' }));
    await userEvent.click(screen.getByRole('button', { name: '位置・区間 2' }));
    expect(onChange.mock.calls).toEqual([['track'], ['position']]);
  });
});
