import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ViewerDiffSelectionBar } from './ViewerDiffSelectionBar';

const baseProps = {
  count: 3,
  onClear: vi.fn(),
  onMerge: vi.fn(),
  onRemove: vi.fn(),
  mergeDisabled: false,
  removeDisabled: false,
  busy: false
};

describe('ViewerDiffSelectionBar', () => {
  it('選択件数を出す', () => {
    render(<ViewerDiffSelectionBar {...baseProps} count={3} />);
    expect(screen.getByText(/選択中/).textContent).toBe('選択中 3 ページ');
  });

  it('mergeDisabled なら「まとめる」が disabled', () => {
    render(<ViewerDiffSelectionBar {...baseProps} mergeDisabled />);
    expect(screen.getByRole('button', { name: 'まとめる' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'グループから外す' })).not.toBeDisabled();
  });

  it('removeDisabled なら「グループから外す」が disabled', () => {
    render(<ViewerDiffSelectionBar {...baseProps} removeDisabled />);
    expect(screen.getByRole('button', { name: 'グループから外す' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'まとめる' })).not.toBeDisabled();
  });

  it('解除・まとめる・外すを押すとそれぞれのコールバックを呼ぶ', async () => {
    const onClear = vi.fn();
    const onMerge = vi.fn();
    const onRemove = vi.fn();
    render(
      <ViewerDiffSelectionBar
        {...baseProps}
        onClear={onClear}
        onMerge={onMerge}
        onRemove={onRemove}
      />
    );

    await userEvent.click(screen.getByRole('button', { name: '解除' }));
    expect(onClear).toHaveBeenCalledTimes(1);

    await userEvent.click(screen.getByRole('button', { name: 'まとめる' }));
    expect(onMerge).toHaveBeenCalledTimes(1);

    await userEvent.click(screen.getByRole('button', { name: 'グループから外す' }));
    expect(onRemove).toHaveBeenCalledTimes(1);
  });

  it('busy 中は全ボタンが disabled', () => {
    render(<ViewerDiffSelectionBar {...baseProps} busy />);
    expect(screen.getByRole('button', { name: '解除' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'まとめる' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'グループから外す' })).toBeDisabled();
  });
});
