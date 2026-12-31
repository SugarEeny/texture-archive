import { describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { InboxSearchInput } from './InboxSearchInput';

describe('InboxSearchInput', () => {
  it('入力すると確定値（デバウンス後）が onCommit に渡る', async () => {
    const onCommit = vi.fn();
    render(<InboxSearchInput q='' onCommit={onCommit} placeholder='題名・ID で絞り込み' />);
    await userEvent.setup().type(screen.getByPlaceholderText('題名・ID で絞り込み'), '魔女');

    await waitFor(() => expect(onCommit).toHaveBeenLastCalledWith('魔女'));
  });

  it('× で文字が消え、空の検索語が onCommit に渡る', async () => {
    const onCommit = vi.fn();
    render(<InboxSearchInput q='魔女' onCommit={onCommit} placeholder='題名・ID で絞り込み' />);
    await userEvent.setup().click(screen.getByRole('button', { name: 'クリア' }));

    expect(screen.getByPlaceholderText('題名・ID で絞り込み')).toHaveValue('');
    await waitFor(() => expect(onCommit).toHaveBeenLastCalledWith(''));
  });

  it('q が外から変わると入力欄の文字も追従し、onCommit は呼ばれない', async () => {
    const onCommit = vi.fn();
    const { rerender } = render(
      <InboxSearchInput q='abc' onCommit={onCommit} placeholder='題名・ID で絞り込み' />
    );
    const input = screen.getByPlaceholderText('題名・ID で絞り込み');
    expect(input).toHaveValue('abc');

    rerender(<InboxSearchInput q='' onCommit={onCommit} placeholder='題名・ID で絞り込み' />);
    expect(input).toHaveValue('');
    await new Promise((r) => setTimeout(r, 300));
    expect(onCommit).not.toHaveBeenCalled();
  });
});
