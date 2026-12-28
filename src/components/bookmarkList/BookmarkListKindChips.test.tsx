import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { BookmarkListKindChips } from './BookmarkListKindChips';

const counts = { all: 18, video: 6, audio: 5, image: 0, document: 3 };

describe('BookmarkListKindChips', () => {
  it('件数つきのチップを並べ、選択中を示す', () => {
    render(<BookmarkListKindChips counts={counts} value='audio' onChange={vi.fn()} />);
    expect(screen.getByRole('tab', { name: /すべて/ })).toHaveAttribute('aria-selected', 'false');
    expect(screen.getByRole('tab', { name: /音声/ })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByText('18')).toBeInTheDocument();
  });

  it('0 件の種類は無効で選べない', async () => {
    const onChange = vi.fn();
    render(<BookmarkListKindChips counts={counts} value='all' onChange={onChange} />);
    expect(screen.getByRole('tab', { name: /画像/ })).toBeDisabled();
    await userEvent.click(screen.getByRole('tab', { name: /画像/ }));
    expect(onChange).not.toHaveBeenCalled();
  });

  it('押した種類を通知する', async () => {
    const onChange = vi.fn();
    render(<BookmarkListKindChips counts={counts} value='all' onChange={onChange} />);
    await userEvent.click(screen.getByRole('tab', { name: /小説/ }));
    expect(onChange).toHaveBeenCalledWith('document');
  });
});
