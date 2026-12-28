import { describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { CreatorsHeaderBar } from './CreatorsHeaderBar';

function setup(count = 0) {
  const onCommit = vi.fn();
  render(
    <CreatorsHeaderBar
      search={{ q: '', onCommit, placeholder: 'クリエイター名で検索' }}
      filter={{
        count,
        renderDrawer: (open) => (open ? <div role='dialog' aria-label='ドロワー' /> : null)
      }}
    />
  );
  return { onCommit, user: userEvent.setup() };
}

describe('CreatorsHeaderBar', () => {
  it('見出し「クリエイターの取り込み」。SP では sr-only、切り替えは置かない', () => {
    setup();
    const h1 = screen.getByRole('heading', { level: 1, name: 'クリエイターの取り込み' });
    expect(h1.className).toContain('max-lg:sr-only');
    expect(h1.className).toContain('text-xl');
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
  });

  it('検索欄に入力すると onCommit（デバウンス後）', async () => {
    const { onCommit, user } = setup();
    await user.type(screen.getByPlaceholderText('クリエイター名で検索'), 'おに');
    await waitFor(() => expect(onCommit).toHaveBeenCalledWith('おに'));
  });

  it('絞り込みボタンでドロワーを開く。条件の数はバッジに出る', async () => {
    const { user } = setup(2);
    await user.click(screen.getByRole('button', { name: '絞り込み（2件適用中）' }));
    expect(screen.getByRole('dialog', { name: 'ドロワー' })).toBeInTheDocument();
  });
});
