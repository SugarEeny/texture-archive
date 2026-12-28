import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ViewerDiffRecomputeConfirm } from './ViewerDiffRecomputeConfirm';

describe('ViewerDiffRecomputeConfirm', () => {
  it('open でなければ何も描かない', () => {
    const { container } = render(
      <ViewerDiffRecomputeConfirm
        open={false}
        onConfirm={vi.fn()}
        onCancel={vi.fn()}
        busy={false}
      />
    );
    expect(container).toBeEmptyDOMElement();
  });

  it('open なら見出しと本文を出す', () => {
    render(<ViewerDiffRecomputeConfirm open onConfirm={vi.fn()} onCancel={vi.fn()} busy={false} />);
    expect(screen.getByText('手動修正があります')).toBeInTheDocument();
    expect(screen.getByText('計算し直すと、手で直したグループは消えます。')).toBeInTheDocument();
    expect(screen.getByRole('group', { name: '手動修正があります' })).toBeInTheDocument();
  });

  it('確定・やめるでそれぞれのコールバックを呼ぶ', async () => {
    const onConfirm = vi.fn();
    const onCancel = vi.fn();
    render(
      <ViewerDiffRecomputeConfirm open onConfirm={onConfirm} onCancel={onCancel} busy={false} />
    );

    await userEvent.click(screen.getByRole('button', { name: '手直しを捨てて計算し直す' }));
    expect(onConfirm).toHaveBeenCalledTimes(1);

    await userEvent.click(screen.getByRole('button', { name: 'やめる' }));
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it('busy 中は両方のボタンが disabled', () => {
    render(<ViewerDiffRecomputeConfirm open onConfirm={vi.fn()} onCancel={vi.fn()} busy />);
    expect(screen.getByRole('button', { name: '手直しを捨てて計算し直す' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'やめる' })).toBeDisabled();
  });
});
