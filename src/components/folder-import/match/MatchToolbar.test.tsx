import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MatchToolbar } from './MatchToolbar';

function setup(over: Partial<React.ComponentProps<typeof MatchToolbar>> = {}) {
  const selectAll = vi.fn();
  const register = vi.fn();
  render(
    <MatchToolbar
      q=''
      onSearch={vi.fn()}
      sort='path'
      onSort={vi.fn()}
      targetCount={18204}
      pickCount={0}
      bulkActions={[{ label: 'すべて選ぶ', onSelect: selectAll }]}
      pickActions={[{ label: '新規登録へ回す', onSelect: register }]}
      busy={false}
      narrow={false}
      {...over}
    />
  );
  return { selectAll, register, user: userEvent.setup() };
}

describe('MatchToolbar', () => {
  it('ふだんは対象の件数と、区分のまとめ操作を出す', async () => {
    const { user, selectAll } = setup();
    expect(screen.getByRole('status')).toHaveTextContent('取り込みの対象 18,204 件');
    expect(screen.queryByRole('button', { name: '新規登録へ回す' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'すべて選ぶ' }));
    expect(selectAll).toHaveBeenCalled();
  });

  it('選んでいる間は、選んだものへの操作に替わる', () => {
    setup({ pickCount: 2 });
    expect(screen.getByRole('status')).toHaveTextContent('新規登録へ回す 2 件を選択中');
    expect(screen.getByRole('button', { name: '新規登録へ回す' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'すべて選ぶ' })).not.toBeInTheDocument();
  });

  it('SP では 1 つのメニューにまとめる', async () => {
    const { user, register } = setup({ narrow: true, pickCount: 1 });
    await user.click(screen.getByRole('button', { name: 'まとめて操作' }));
    await user.click(screen.getByRole('menuitem', { name: '新規登録へ回す' }));
    expect(register).toHaveBeenCalled();
  });
});
