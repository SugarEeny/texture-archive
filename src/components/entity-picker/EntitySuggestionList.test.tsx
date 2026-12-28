import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { EntitySuggestionItem } from '@/services/api/types';
import type { RankedSuggestion } from '@/utils/entitySuggestions';
import { EntitySuggestionList } from './EntitySuggestionList';

/** 候補1件を組み立てる。並び順は rankEntitySuggestions が決めるので、テストは並んだ結果を直接渡す */
function suggestion(name: string, count: number, id = name.length): RankedSuggestion {
  const person: EntitySuggestionItem = {
    id,
    name,
    distinguishingText: null,
    iconPath: null,
    imageUrl: null,
    totalCount: count,
    countsByContentType: {},
    aliases: []
  };
  return { person, count, matchKind: 'prefix' };
}

describe('EntitySuggestionList', () => {
  it('実績あり→なしの境界に区切り見出しを1つだけ入れる', () => {
    render(
      <EntitySuggestionList
        kind='creator'
        items={[
          suggestion('あかり', 3, 1),
          suggestion('いおり', 1, 2),
          suggestion('うみの', 0, 3),
          suggestion('えまり', 0, 4)
        ]}
        activeIndex={0}
        onSelect={vi.fn()}
      />
    );

    expect(screen.getAllByText('実績なし')).toHaveLength(1);
  });

  it('全員に実績があれば区切り見出しは出ない', () => {
    render(
      <EntitySuggestionList
        kind='creator'
        items={[suggestion('あかり', 3, 1), suggestion('いおり', 1, 2)]}
        activeIndex={0}
        onSelect={vi.fn()}
      />
    );

    expect(screen.queryByText('実績なし')).not.toBeInTheDocument();
  });

  it('全員が実績なしでも区切り見出しは出ない', () => {
    render(
      <EntitySuggestionList
        kind='creator'
        items={[suggestion('あかり', 0, 1), suggestion('いおり', 0, 2)]}
        activeIndex={0}
        onSelect={vi.fn()}
      />
    );

    expect(screen.queryByText('実績なし')).not.toBeInTheDocument();
  });

  it('boundaryLabel を指定するとその見出しになる', () => {
    render(
      <EntitySuggestionList
        kind='creator'
        items={[suggestion('あかり', 3, 1), suggestion('いおり', 0, 2)]}
        activeIndex={0}
        onSelect={vi.fn()}
        boundaryLabel='漫画での実績なし'
      />
    );

    expect(screen.getByText('漫画での実績なし')).toBeInTheDocument();
    expect(screen.queryByText('実績なし')).not.toBeInTheDocument();
  });

  it('activeIndex の行だけ aria-selected が true になる', () => {
    render(
      <EntitySuggestionList
        kind='creator'
        items={[suggestion('あかり', 3, 1), suggestion('いおり', 2, 2), suggestion('うみの', 1, 3)]}
        activeIndex={1}
        onSelect={vi.fn()}
      />
    );

    const options = screen.getAllByRole('option');
    expect(options.map((o) => o.getAttribute('aria-selected'))).toEqual(['false', 'true', 'false']);
  });

  it('行をクリックすると onSelect に該当 item が渡る', async () => {
    const onSelect = vi.fn();
    const items = [suggestion('あかり', 3, 1), suggestion('いおり', 2, 2)];
    render(
      <EntitySuggestionList kind='creator' items={items} activeIndex={0} onSelect={onSelect} />
    );

    await userEvent.click(screen.getByText('いおり'));

    expect(onSelect).toHaveBeenCalledWith(items[1]);
  });

  it('区切り見出しは option として数えない', () => {
    render(
      <EntitySuggestionList
        kind='creator'
        items={[suggestion('あかり', 3, 1), suggestion('いおり', 0, 2)]}
        activeIndex={0}
        onSelect={vi.fn()}
      />
    );

    expect(screen.getAllByRole('option')).toHaveLength(2);
  });

  it('候補0件のとき emptyContent を表示する', () => {
    render(
      <EntitySuggestionList
        kind='creator'
        items={[]}
        activeIndex={0}
        onSelect={vi.fn()}
        emptyContent={<span>+「はるた」を追加</span>}
      />
    );

    expect(screen.getByText('+「はるた」を追加')).toBeInTheDocument();
  });

  it('候補があるときは emptyContent を表示しない', () => {
    render(
      <EntitySuggestionList
        kind='creator'
        items={[suggestion('あかり', 3, 1)]}
        activeIndex={0}
        onSelect={vi.fn()}
        emptyContent={<span>+「はるた」を追加</span>}
      />
    );

    expect(screen.queryByText('+「はるた」を追加')).not.toBeInTheDocument();
  });

  it('候補0件で emptyContent 未指定なら何も出さない', () => {
    render(<EntitySuggestionList kind='creator' items={[]} activeIndex={0} onSelect={vi.fn()} />);

    expect(screen.getByRole('listbox')).toBeEmptyDOMElement();
  });

  it('行のホバーで onActiveIndexChange にその index を渡す', async () => {
    const onActiveIndexChange = vi.fn();
    render(
      <EntitySuggestionList
        kind='creator'
        items={[suggestion('あかり', 3, 1), suggestion('いおり', 2, 2)]}
        activeIndex={0}
        onSelect={vi.fn()}
        onActiveIndexChange={onActiveIndexChange}
      />
    );

    await userEvent.hover(screen.getAllByRole('option')[1]);

    expect(onActiveIndexChange).toHaveBeenCalledWith(1);
  });

  it('className を listbox に付与する', () => {
    render(
      <EntitySuggestionList
        kind='creator'
        items={[]}
        activeIndex={0}
        onSelect={vi.fn()}
        className='max-h-60'
      />
    );

    expect(screen.getByRole('listbox')).toHaveClass('max-h-60');
  });
});
