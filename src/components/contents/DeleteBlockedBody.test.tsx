import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { DeleteBlockedBody } from './DeleteBlockedBody';

describe('DeleteBlockedBody', () => {
  it('理由と作品名を出し、閉じるだけを置く', async () => {
    const onClose = vi.fn();
    render(
      <DeleteBlockedBody
        blocked={{
          message: 'アップロードが終わっていない作品は削除できません',
          titles: ['A', 'B']
        }}
        onClose={onClose}
      />
    );
    expect(screen.getByRole('heading', { name: '削除できません' })).toBeInTheDocument();
    expect(
      screen.getByText('アップロードが終わっていない作品は削除できません')
    ).toBeInTheDocument();
    expect(screen.getAllByRole('listitem').map((li) => li.textContent)).toEqual(['A', 'B']);
    expect(screen.getAllByRole('button').map((b) => b.textContent)).toEqual(['閉じる']);
    await userEvent.click(screen.getByRole('button', { name: '閉じる' }));
    expect(onClose).toHaveBeenCalled();
  });

  it('作品名が無ければ一覧を出さない', () => {
    render(<DeleteBlockedBody blocked={{ message: 'だめ', titles: [] }} onClose={vi.fn()} />);
    expect(screen.queryByRole('list')).not.toBeInTheDocument();
  });
});
