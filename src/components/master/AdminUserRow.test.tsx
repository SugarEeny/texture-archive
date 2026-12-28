import { describe, it, expect, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AdminUserRow } from './AdminUserRow';
import type { ManagedUser } from '@/services/api';

function makeUser(over: Partial<ManagedUser> = {}): ManagedUser {
  return {
    id: 'u1',
    username: 'alice',
    role: 'user',
    disabledAt: null,
    maturityAllows: [],
    allowUnratedContent: false,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...over
  };
}

function renderRow(props: Partial<React.ComponentProps<typeof AdminUserRow>> = {}) {
  const onOpen = vi.fn();
  render(<AdminUserRow user={makeUser()} isSelf={false} onOpen={onOpen} {...props} />);
  return { onOpen };
}

describe('AdminUserRow', () => {
  it('ユーザー名・権限バッジ・作成日を出す', () => {
    renderRow({ user: makeUser({ role: 'admin' }) });
    expect(screen.getByText('alice')).toBeInTheDocument();
    expect(screen.getByText('管理者')).toBeInTheDocument();
    expect(screen.getByText(/作成/)).toBeInTheDocument();
  });

  it('一般ユーザーは「一般」バッジ', () => {
    renderRow();
    expect(screen.getByText('一般')).toBeInTheDocument();
    expect(screen.queryByText('管理者')).not.toBeInTheDocument();
  });

  it('無効化済みなら「無効」バッジを出し、ユーザー名に打ち消し線を引く', () => {
    renderRow({ user: makeUser({ disabledAt: '2026-02-01T00:00:00.000Z' }) });
    expect(screen.getByText('無効')).toBeInTheDocument();
    expect(screen.getByText('alice').closest('[data-slot="item-title"]')).toHaveClass(
      'line-through'
    );
  });

  it('有効なユーザーには「無効」バッジも打ち消し線も付けない', () => {
    renderRow();
    expect(screen.queryByText('無効')).not.toBeInTheDocument();
    expect(screen.getByText('alice').closest('[data-slot="item-title"]')).not.toHaveClass(
      'line-through'
    );
  });

  it('視聴制限ありなら「視聴制限」バッジを出す', () => {
    renderRow({ user: makeUser({ maturityAllows: ['all'] }) });
    expect(screen.getByText('視聴制限')).toBeInTheDocument();
  });

  it('自分自身の行には（自分）が付く', () => {
    renderRow({ isSelf: true });
    expect(screen.getByText('（自分）')).toBeInTheDocument();
  });

  // 行そのものが 1 つのボタン。視聴制限・有効化/無効化・削除はダイアログの「⋯」の中にあるので、行には出さない
  it('行を押すと、そのユーザーを渡して onOpen が呼ばれる', async () => {
    const target = makeUser({ id: 'u9' });
    const { onOpen } = renderRow({ user: target });
    await userEvent.click(screen.getByRole('button', { name: /alice/ }));
    expect(onOpen).toHaveBeenCalledExactlyOnceWith(target);
  });

  it('行の中のボタンは 1 つだけで、操作ボタンは出ない', () => {
    renderRow();
    expect(within(screen.getByRole('listitem')).getAllByRole('button')).toHaveLength(1);
    for (const name of ['編集', '削除', '無効化', '有効化', '視聴制限']) {
      expect(screen.queryByRole('button', { name })).not.toBeInTheDocument();
    }
  });
});
