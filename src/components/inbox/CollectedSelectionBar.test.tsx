import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { CollectedSelectionBar } from './CollectedSelectionBar';

function setup(selectedCount = 3) {
  const onClear = vi.fn();
  const onSelectAll = vi.fn();
  const onDelete = vi.fn();
  render(
    <CollectedSelectionBar
      selectedCount={selectedCount}
      onClear={onClear}
      onSelectAll={onSelectAll}
      onDelete={onDelete}
    />
  );
  return { onClear, onSelectAll, onDelete };
}

describe('CollectedSelectionBar', () => {
  it('選択中の件数を出す', () => {
    setup(3);
    expect(screen.getByText('3件選択中')).toBeInTheDocument();
  });

  it('× で選択解除・すべて選択・削除がそれぞれ呼ばれる', async () => {
    const user = userEvent.setup();
    const { onClear, onSelectAll, onDelete } = setup();

    await user.click(screen.getByRole('button', { name: '選択解除' }));
    expect(onClear).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole('button', { name: 'すべて選択' }));
    expect(onSelectAll).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole('button', { name: '削除' }));
    expect(onDelete).toHaveBeenCalledTimes(1);
  });

  it('削除は destructive の見た目（面ではなく文字と枠）', () => {
    setup();
    const deleteButton = screen.getByRole('button', { name: '削除' });
    expect(deleteButton).toHaveClass('text-destructive');
    expect(deleteButton).not.toHaveClass('bg-destructive');
  });

  it('0件のときは削除を押せない', () => {
    setup(0);
    expect(screen.getByRole('button', { name: '削除' })).toBeDisabled();
  });

  it('見出し行と同じ高さ（差し替わっても下の帯が動かない）', () => {
    const { container } = render(
      <CollectedSelectionBar
        selectedCount={1}
        onClear={vi.fn()}
        onSelectAll={vi.fn()}
        onDelete={vi.fn()}
      />
    );
    expect(container.firstElementChild).toHaveClass('h-10');
  });
});
