import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { InboxFilterDrawerShell, FilterEyebrow } from './InboxFilterDrawerShell';

function setup(open = true) {
  const onOpenChange = vi.fn();
  const onReset = vi.fn();
  render(
    <InboxFilterDrawerShell
      open={open}
      onOpenChange={onOpenChange}
      onReset={onReset}
      showLabel='12 支払先を表示'
    >
      <FilterEyebrow>節の見出し</FilterEyebrow>
      <p>節の中身</p>
    </InboxFilterDrawerShell>
  );
  return { onOpenChange, onReset, user: userEvent.setup() };
}

describe('InboxFilterDrawerShell', () => {
  it('タイトル「絞り込み」と children を出す', () => {
    setup();
    expect(screen.getByRole('dialog', { name: '絞り込み' })).toBeInTheDocument();
    expect(screen.getByText('節の見出し')).toBeInTheDocument();
    expect(screen.getByText('節の中身')).toBeInTheDocument();
  });

  it('閉じていれば何も出ない', () => {
    setup(false);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('リセットは onReset だけを呼び、閉じない', async () => {
    const { onReset, onOpenChange, user } = setup();
    await user.click(screen.getByRole('button', { name: 'リセット' }));
    expect(onReset).toHaveBeenCalledTimes(1);
    expect(onOpenChange).not.toHaveBeenCalled();
  });

  it('showLabel の主ボタン・× ・Esc で閉じる', async () => {
    const { onOpenChange, user } = setup();
    await user.click(screen.getByRole('button', { name: '12 支払先を表示' }));
    await user.click(screen.getByRole('button', { name: '閉じる' }));
    await user.keyboard('{Escape}');
    expect(onOpenChange).toHaveBeenCalledTimes(3);
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });
});
