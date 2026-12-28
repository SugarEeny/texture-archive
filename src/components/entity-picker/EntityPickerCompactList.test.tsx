import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { EntitySuggestionItem } from '@/services/api/types';
import type { RankedSuggestion } from '@/utils/entitySuggestions';
import { EntityPickerCompactList } from './EntityPickerCompactList';

/** 並び順は呼び出し側（rankEntitySuggestions）が決めるので、テストは並んだ結果を直接渡す */
function suggestion(
  id: number,
  name: string,
  count: number,
  distinguishingText: string | null = null,
  matchedAlias?: string
): RankedSuggestion {
  const person: EntitySuggestionItem = {
    id,
    name,
    distinguishingText,
    iconPath: null,
    imageUrl: null,
    totalCount: count,
    countsByContentType: {},
    aliases: []
  };
  return { person, count, matchKind: 'prefix', matchedAlias };
}

const ITEMS = [
  suggestion(1, 'あかり', 3, '声優'),
  suggestion(2, 'いおり', 1),
  suggestion(3, 'うみの', 0),
  suggestion(4, 'えまり', 0)
];

describe('EntityPickerCompactList', () => {
  it('候補を1行ずつ option として並べる', () => {
    render(
      <EntityPickerCompactList
        kind='creator'
        items={ITEMS}
        selectedIds={new Set()}
        onToggle={vi.fn()}
      />
    );

    expect(screen.getByRole('listbox')).toBeInTheDocument();
    expect(screen.getAllByRole('option')).toHaveLength(4);
  });

  // role='listbox' を名乗る以上、複数選べないのに multiselectable を true にすると
  // 支援技術に嘘をつくことになる（単一選択モードのモーダルから false が渡る）
  it('既定では複数選択可能な listbox として名乗る', () => {
    render(
      <EntityPickerCompactList
        kind='creator'
        items={ITEMS}
        selectedIds={new Set()}
        onToggle={vi.fn()}
      />
    );

    expect(screen.getByRole('listbox')).toHaveAttribute('aria-multiselectable', 'true');
  });

  it('multiSelectable={false} なら複数選択可能とは名乗らない', () => {
    render(
      <EntityPickerCompactList
        kind='creator'
        items={ITEMS}
        selectedIds={new Set()}
        onToggle={vi.fn()}
        multiSelectable={false}
      />
    );

    expect(screen.getByRole('listbox')).toHaveAttribute('aria-multiselectable', 'false');
  });

  it('識別テキストと件数バッジを出す（実績0件はバッジを出さない）', () => {
    render(
      <EntityPickerCompactList
        kind='creator'
        items={ITEMS}
        selectedIds={new Set()}
        onToggle={vi.fn()}
      />
    );

    expect(screen.getByText('声優')).toBeInTheDocument();
    expect(screen.getByText('3件')).toBeInTheDocument();
    expect(screen.queryByText('0件')).not.toBeInTheDocument();
  });

  it('matchedAlias があれば「（旧: ○○）」と補足する', () => {
    render(
      <EntityPickerCompactList
        kind='creator'
        items={[suggestion(1, 'やまだたろう', 0, null, 'はるた')]}
        selectedIds={new Set()}
        onToggle={vi.fn()}
      />
    );

    expect(screen.getByText('（旧: はるた）')).toBeInTheDocument();
  });

  it('matchedAlias が無ければ補足を表示しない', () => {
    render(
      <EntityPickerCompactList
        kind='creator'
        items={ITEMS}
        selectedIds={new Set()}
        onToggle={vi.fn()}
      />
    );

    expect(screen.queryByText(/旧:/)).not.toBeInTheDocument();
  });

  it('実績あり→なしの境界に区切りを1つだけ入れる', () => {
    render(
      <EntityPickerCompactList
        kind='creator'
        items={ITEMS}
        selectedIds={new Set()}
        onToggle={vi.fn()}
        boundaryLabel='漫画での実績なし'
      />
    );

    expect(screen.getAllByText('漫画での実績なし')).toHaveLength(1);
  });

  it('全員に実績があれば区切りは出ない', () => {
    render(
      <EntityPickerCompactList
        kind='creator'
        items={[suggestion(1, 'あかり', 3), suggestion(2, 'いおり', 1)]}
        selectedIds={new Set()}
        onToggle={vi.fn()}
      />
    );

    expect(screen.queryByText('実績なし')).not.toBeInTheDocument();
  });

  it('行をクリックすると onToggle に id を渡す', async () => {
    const onToggle = vi.fn();
    render(
      <EntityPickerCompactList
        kind='creator'
        items={ITEMS}
        selectedIds={new Set()}
        onToggle={onToggle}
      />
    );

    await userEvent.click(screen.getByText('いおり'));

    expect(onToggle).toHaveBeenCalledWith(2);
  });

  it('行が Tab で到達でき、Enter で選択できる', async () => {
    const onToggle = vi.fn();
    render(
      <EntityPickerCompactList
        kind='creator'
        items={ITEMS}
        selectedIds={new Set()}
        onToggle={onToggle}
      />
    );

    await userEvent.tab();

    expect(screen.getAllByRole('option')[0]).toHaveFocus();

    await userEvent.keyboard('{Enter}');

    expect(onToggle).toHaveBeenCalledWith(1);
  });

  it('Space でも選択できる', async () => {
    const onToggle = vi.fn();
    render(
      <EntityPickerCompactList
        kind='creator'
        items={ITEMS}
        selectedIds={new Set()}
        onToggle={onToggle}
      />
    );

    await userEvent.tab();
    await userEvent.tab();
    await userEvent.keyboard(' ');

    expect(onToggle).toHaveBeenCalledWith(2);
  });

  it('Enter / Space 以外のキーでは選択しない', async () => {
    const onToggle = vi.fn();
    render(
      <EntityPickerCompactList
        kind='creator'
        items={ITEMS}
        selectedIds={new Set()}
        onToggle={onToggle}
      />
    );

    await userEvent.tab();
    await userEvent.keyboard('a');
    await userEvent.keyboard('{ArrowDown}');

    expect(onToggle).not.toHaveBeenCalled();
  });

  it('選択中の行だけ aria-selected="true" になる', () => {
    render(
      <EntityPickerCompactList
        kind='creator'
        items={ITEMS}
        selectedIds={new Set([1, 3])}
        onToggle={vi.fn()}
      />
    );

    const options = screen.getAllByRole('option');
    expect(options.map((o) => o.getAttribute('aria-selected'))).toEqual([
      'true',
      'false',
      'true',
      'false'
    ]);
  });
});
