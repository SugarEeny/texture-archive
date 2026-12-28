import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { PlanRow } from './PlanRow';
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

describe('PlanRow', () => {
  it('題名が変わる行は、取り消し線付きの旧題名 + 新しい題名の2段見出しになる', () => {
    const { container } = render(
      <PlanRow
        row={row({
          contentTitle: '新しい題名',
          changes: [
            { key: 'title', value: '新しい題名', replaces: true, before: '古い題名' },
            { key: 'paid', value: '1188 JPY', replaces: false }
          ]
        })}
      />
    );
    expect(container.querySelector('.line-through')).toHaveTextContent('古い題名');
    expect(screen.getByText('新しい題名')).toBeInTheDocument();
    // 題名の変更は見出しで見せたので、変更点の cell からは除く（重複表示しない）
    expect(screen.queryAllByText('新しい題名')).toHaveLength(1);
  });

  it('題名が変わらない行は作品題名の1段見出しになる', () => {
    const { container } = render(<PlanRow row={row()} />);
    expect(screen.getByText('作品の題名')).toBeInTheDocument();
    expect(container.querySelector('.line-through')).not.toBeInTheDocument();
  });

  it('スキップの理由を出す', () => {
    render(<PlanRow row={row({ skipped: '入れるものがありません', changes: [] })} />);
    expect(screen.getByText(/スキップ/)).toHaveTextContent('入れるものがありません');
  });

  it('注記を出す', () => {
    render(<PlanRow row={row({ notes: ['購入価格が2件以上あるため触りません'] })} />);
    expect(screen.getByText('購入価格が2件以上あるため触りません')).toBeInTheDocument();
  });
});
