import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { CollectedMoreMenu } from './CollectedMoreMenu';

// Radix の DropdownMenu は pointer-events の検査に引っかかるため、既存のメニューのテストと同じ設定にする
const setupUser = () => userEvent.setup({ pointerEventsCheck: 0 });

async function open(user: ReturnType<typeof setupUser>) {
  await user.click(screen.getByRole('button', { name: 'その他の操作' }));
  await screen.findByRole('menu');
}

describe('CollectedMoreMenu', () => {
  it('開くまでメニューは出ない', () => {
    render(<CollectedMoreMenu onSelect={vi.fn()} onApply={vi.fn()} />);
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  });

  it('「選択」で onSelect だけが呼ばれる', async () => {
    const user = setupUser();
    const onSelect = vi.fn();
    const onApply = vi.fn();
    render(<CollectedMoreMenu onSelect={onSelect} onApply={onApply} />);
    await open(user);
    await user.click(screen.getByRole('menuitem', { name: '選択' }));
    expect(onSelect).toHaveBeenCalledTimes(1);
    expect(onApply).not.toHaveBeenCalled();
  });

  it('「一括反映」で onApply だけが呼ばれる', async () => {
    const user = setupUser();
    const onSelect = vi.fn();
    const onApply = vi.fn();
    render(<CollectedMoreMenu onSelect={onSelect} onApply={onApply} />);
    await open(user);
    await user.click(screen.getByRole('menuitem', { name: '一括反映' }));
    expect(onApply).toHaveBeenCalledTimes(1);
    expect(onSelect).not.toHaveBeenCalled();
  });
});
