import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ViewEditDialog } from './ViewEditDialog';

function setup(sharing?: { initial: boolean; description: string }) {
  const onConfirm = vi.fn();
  render(
    <ViewEditDialog
      open
      onOpenChange={vi.fn()}
      currentName='名前'
      currentIcon='bookmark'
      onConfirm={onConfirm}
      sharing={sharing}
    />
  );
  return onConfirm;
}

describe('ViewEditDialog 共有スイッチ', () => {
  it('sharing が無ければスイッチを出さず、isShared も渡さない', async () => {
    const onConfirm = setup();
    expect(screen.queryByRole('switch')).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: '保存' }));
    expect(onConfirm).toHaveBeenCalledWith({ name: '名前', icon: 'bookmark' });
  });

  it('sharing があればスイッチと説明を出し、確定で isShared を渡す', async () => {
    const onConfirm = setup({ initial: false, description: '説明文' });
    expect(screen.getByText('説明文')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('switch'));
    await userEvent.click(screen.getByRole('button', { name: '保存' }));
    expect(onConfirm).toHaveBeenCalledWith({ name: '名前', icon: 'bookmark', isShared: true });
  });
});
