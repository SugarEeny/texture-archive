import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { DuplicateCandidatesHeader } from './DuplicateCandidatesHeader';
import { createMockDuplicateStats } from '@/test-utils/mockDuplicates';

describe('DuplicateCandidatesHeader', () => {
  it('件数・走査・却下が出る', () => {
    render(
      <DuplicateCandidatesHeader
        stats={createMockDuplicateStats()}
        shownPairs={2}
        isLoading={false}
        onRescan={vi.fn()}
      />
    );

    const row = screen.getByTestId('duplicate-scan-stats');
    expect(row).toHaveTextContent('候補');
    expect(row).toHaveTextContent('2');
    expect(row).toHaveTextContent('スキャン 42 ・ 却下 2');
  });

  it('内訳は既定で閉じ、押すと aria-expanded が true になり中身が出る', async () => {
    render(
      <DuplicateCandidatesHeader
        stats={createMockDuplicateStats()}
        shownPairs={2}
        isLoading={false}
        onRescan={vi.fn()}
      />
    );

    const toggle = screen.getByRole('button', { name: /内訳/ });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByText(/精査前/)).not.toBeInTheDocument();

    await userEvent.click(toggle);

    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByText(/精査前 4 \/ 精査済み 1/)).toBeInTheDocument();
    expect(screen.getByText(/ブロック 0: 異なるキー 40/)).toBeInTheDocument();
  });

  // silent cap を作らない。内訳を開かなくても打ち切りだけは常に見える
  it('閉じたままでも truncated と droppedBuckets の警告が出る', () => {
    render(
      <DuplicateCandidatesHeader
        stats={createMockDuplicateStats({ truncated: true, droppedBuckets: 3, droppedRows: 900 })}
        shownPairs={2}
        isLoading={false}
        onRescan={vi.fn()}
      />
    );

    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent('上限に達したため候補の追加を打ち切り');
    expect(alert).toHaveTextContent('3 件（作品参照 900 件）');
  });

  it('再スキャンで onRescan が呼ばれる', async () => {
    const onRescan = vi.fn();
    render(
      <DuplicateCandidatesHeader
        stats={createMockDuplicateStats()}
        shownPairs={2}
        isLoading={false}
        onRescan={onRescan}
      />
    );

    await userEvent.click(screen.getByRole('button', { name: '再スキャン' }));
    expect(onRescan).toHaveBeenCalled();
  });

  it('isLoading で再スキャンが disabled', () => {
    render(
      <DuplicateCandidatesHeader
        stats={createMockDuplicateStats()}
        shownPairs={2}
        isLoading
        onRescan={vi.fn()}
      />
    );

    expect(screen.getByRole('button', { name: '再スキャン' })).toBeDisabled();
  });

  it('stats: null + loading で「スキャン中…」が出る', () => {
    render(<DuplicateCandidatesHeader stats={null} shownPairs={0} isLoading onRescan={vi.fn()} />);

    const row = screen.getByTestId('duplicate-scan-stats');
    expect(row).toHaveTextContent('スキャン中…');
    expect(screen.getByRole('button', { name: /内訳/ })).toBeDisabled();
  });
});
