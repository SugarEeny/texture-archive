import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { PlanPreview } from './PlanPreview';
import type { RowPlan } from '../../../services/api/inboxApplyApi';

function row(overrides: Partial<RowPlan> = {}): RowPlan {
  return {
    collectedId: 1,
    contentId: 10,
    collectedTitle: '採録の題名',
    contentTitle: '作品の題名',
    changes: [{ key: 'paid', value: '1188 JPY', replaces: false }],
    notes: [],
    skipped: null,
    ...overrides
  };
}

describe('PlanPreview', () => {
  it('対象件数と、読み込んだ範囲の適用/スキップ件数を見出しに出す', () => {
    render(
      <PlanPreview
        total={4812}
        rows={[row(), row({ collectedId: 2, skipped: '入れるものがありません', changes: [] })]}
        isLoading={false}
        hasMore
        onLoadMore={vi.fn()}
      />
    );
    expect(screen.getByText('4,812')).toBeInTheDocument();
    expect(screen.getByTestId('plan-summary')).toHaveTextContent('先頭 2 件の内訳');
    expect(screen.getByTestId('plan-summary')).toHaveTextContent('適用 1 / スキップ 1');
  });

  it('内訳の pill を種類ごとに出す（0 件の種類は出さない）', () => {
    render(
      <PlanPreview
        total={2}
        rows={[
          row(),
          row({ collectedId: 2, changes: [{ key: 'tags', value: '+3', replaces: false }] })
        ]}
        isLoading={false}
        hasMore={false}
        onLoadMore={vi.fn()}
      />
    );
    expect(screen.getByText('購入価格 1')).toBeInTheDocument();
    expect(screen.getByText('タグ 1')).toBeInTheDocument();
    // 見出し「作品の題名」には「題名」を含むため、pill 特有の書式（「題名 N」）で判定する
    expect(screen.queryByText(/^題名 \d+$/)).not.toBeInTheDocument();
  });

  it('すべて読み込んだらラベルが「全 N 件の内訳」に変わり、読み込むボタンは消える', () => {
    render(
      <PlanPreview
        total={2}
        rows={[row()]}
        isLoading={false}
        hasMore={false}
        onLoadMore={vi.fn()}
      />
    );
    expect(screen.getByTestId('plan-summary')).toHaveTextContent('全 1 件の内訳');
    expect(screen.queryByRole('button', { name: /すべての明細/ })).not.toBeInTheDocument();
  });

  it('凡例（空欄を埋める / 置き換える）を常に出す', () => {
    render(
      <PlanPreview total={0} rows={[]} isLoading={false} hasMore={false} onLoadMore={vi.fn()} />
    );
    expect(screen.getByText('空欄を埋める')).toBeInTheDocument();
    expect(screen.getByText('既にある値を置き換える')).toBeInTheDocument();
  });

  it('残りがあれば「すべての明細を読み込む」で続きを取る', async () => {
    const onLoadMore = vi.fn();
    render(
      <PlanPreview total={300} rows={[row()]} isLoading={false} hasMore onLoadMore={onLoadMore} />
    );
    await userEvent.click(screen.getByRole('button', { name: /すべての明細を読み込む/ }));
    expect(onLoadMore).toHaveBeenCalled();
  });
});
