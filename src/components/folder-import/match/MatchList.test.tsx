import { describe, it, expect, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';

vi.mock('react-virtuoso', () => ({
  Virtuoso: ({
    data,
    itemContent
  }: {
    data: unknown[];
    itemContent: (index: number, item: unknown) => ReactNode;
  }) => (
    <div>
      {data.map((item, index) => (
        <div key={index}>{itemContent(index, item)}</div>
      ))}
    </div>
  )
}));

import { makeImportItem, makeImportTarget } from '@/test-utils/folderImportFixtures';
import { MatchList } from './MatchList';

const target = makeImportTarget();
const matched = makeImportItem({ id: 1, name: 'A', matchKind: 'id', decision: 'target', target });
const waiting = makeImportItem({ id: 2, name: 'B', matchKind: 'waiting', externalId: '9' });
const done = makeImportItem({ id: 3, name: 'C', state: 'done', decision: 'target', target });

function setup(over: Partial<React.ComponentProps<typeof MatchList>> = {}) {
  const props = { onSelect: vi.fn(), onToggle: vi.fn(), onLoadMore: vi.fn() };
  render(
    <MatchList
      items={[matched, waiting, done]}
      selectedId={2}
      narrow={false}
      hasMore={false}
      isPicked={(item) => item.id === 2}
      onClearSearch={null}
      {...props}
      {...over}
    />
  );
  return { ...props, user: userEvent.setup() };
}

describe('MatchList', () => {
  it('元のファイルと取り込む先を並べ、対象と選択中にチェックを付ける', () => {
    setup();
    const [a, b, c] = screen.getAllByRole('option');
    expect(within(a).getByText('星屑の図書館')).toBeInTheDocument();
    expect(within(a).getByRole('checkbox')).toBeChecked();
    expect(within(b).getByText('採録がまだありません')).toBeInTheDocument();
    expect(within(b).getByRole('checkbox')).toBeChecked();
    expect(b).toHaveAttribute('aria-selected', 'true');
    // 取り込み済みは選べない
    expect(within(c).queryByRole('checkbox')).not.toBeInTheDocument();
  });

  it('チェックを押しても、行は開かない', async () => {
    const { user, onSelect, onToggle } = setup();
    await user.click(screen.getByRole('checkbox', { name: 'Aを選ぶ' }));
    expect(onToggle).toHaveBeenCalledWith(matched);
    expect(onSelect).not.toHaveBeenCalled();
    await user.click(screen.getByText('A'));
    expect(onSelect).toHaveBeenCalledWith(matched);
  });

  it('0 件のときは、絞り込みを消せる', async () => {
    const onClearSearch = vi.fn();
    const { user } = setup({ items: [], onClearSearch });
    await user.click(screen.getByRole('button', { name: '絞り込みを消す' }));
    expect(onClearSearch).toHaveBeenCalled();
  });
});
