import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ViewerDiffStateRow } from './ViewerDiffStateRow';

const baseProps = {
  status: 'computed' as const,
  groupCount: 9,
  pageCount: 45,
  computedAt: '2026-09-22T12:00:00.000Z',
  edited: false,
  canEdit: true,
  selecting: false,
  onToggleSelecting: vi.fn(),
  onRecompute: vi.fn(),
  recomputing: false
};

describe('ViewerDiffStateRow', () => {
  it('自動判定の文言と件数・日付を出す', () => {
    render(<ViewerDiffStateRow {...baseProps} />);
    expect(screen.getByText('自動判定')).toBeInTheDocument();
    expect(screen.getByText(/9 組 \/ 45 枚/)).toBeInTheDocument();
    expect(screen.getByText(/2026\/9\/22 計算/)).toBeInTheDocument();
  });

  it('edited なら「手動修正あり」の枠バッジを出し、件数はそのまま', () => {
    render(<ViewerDiffStateRow {...baseProps} edited />);
    expect(screen.getByText('手動修正あり')).toBeInTheDocument();
    expect(screen.queryByText('自動判定')).not.toBeInTheDocument();
    expect(screen.getByText(/9 組 \/ 45 枚/)).toBeInTheDocument();
  });

  it('computedAt が無ければ計算日時を出さない', () => {
    render(<ViewerDiffStateRow {...baseProps} computedAt={null} />);
    expect(screen.getByText(/9 組 \/ 45 枚/).textContent).toBe('· 9 組 / 45 枚');
  });

  it('status が computed でなければ何も描かない', () => {
    const { container: noneContainer } = render(
      <ViewerDiffStateRow {...baseProps} status='none' />
    );
    expect(noneContainer).toBeEmptyDOMElement();

    const { container: nullContainer } = render(
      <ViewerDiffStateRow {...baseProps} status={null} />
    );
    expect(nullContainer).toBeEmptyDOMElement();
  });

  it('canEdit が false なら選択・再計算の操作を出さない', () => {
    render(<ViewerDiffStateRow {...baseProps} canEdit={false} />);
    expect(screen.queryByRole('button', { name: '選択' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /再計算/ })).not.toBeInTheDocument();
  });

  it('選択トグルは aria-pressed を反映し、押すと onToggleSelecting を呼ぶ', async () => {
    const onToggleSelecting = vi.fn();
    const { rerender } = render(
      <ViewerDiffStateRow {...baseProps} onToggleSelecting={onToggleSelecting} />
    );
    const button = screen.getByRole('button', { name: '選択' });
    expect(button).toHaveAttribute('aria-pressed', 'false');

    await userEvent.click(button);
    expect(onToggleSelecting).toHaveBeenCalledTimes(1);

    rerender(<ViewerDiffStateRow {...baseProps} selecting onToggleSelecting={onToggleSelecting} />);
    expect(screen.getByRole('button', { name: '選択' })).toHaveAttribute('aria-pressed', 'true');
  });

  it('再計算は recomputing 中は disabled で「計算中…」を出す', () => {
    render(<ViewerDiffStateRow {...baseProps} recomputing />);
    const button = screen.getByRole('button', { name: /計算中/ });
    expect(button).toBeDisabled();
    expect(screen.queryByText('再計算')).not.toBeInTheDocument();
  });

  it('再計算を押すと onRecompute を呼ぶ', async () => {
    const onRecompute = vi.fn();
    render(<ViewerDiffStateRow {...baseProps} onRecompute={onRecompute} />);
    await userEvent.click(screen.getByRole('button', { name: '再計算' }));
    expect(onRecompute).toHaveBeenCalledTimes(1);
  });
});
