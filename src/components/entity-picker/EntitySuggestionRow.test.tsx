import { describe, it, expect, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { EntitySuggestionItem } from '@/services/api/types';
import type { RankedSuggestion } from '@/utils/entitySuggestions';
import { EntitySuggestionRow } from './EntitySuggestionRow';

/** 候補1件を組み立てる。テスト側で気にしない項目は既定値で埋める */
function suggestion(
  overrides: Partial<EntitySuggestionItem> & { name: string },
  count = 0,
  matchedAlias?: string
): RankedSuggestion {
  return {
    person: {
      id: 1,
      distinguishingText: null,
      iconPath: null,
      imageUrl: null,
      totalCount: 0,
      countsByContentType: {},
      aliases: [],
      ...overrides
    },
    count,
    matchKind: 'prefix',
    matchedAlias
  };
}

describe('EntitySuggestionRow', () => {
  it('名前と識別テキストを表示する', () => {
    render(
      <EntitySuggestionRow
        kind='creator'
        item={suggestion({ name: 'はるた', distinguishingText: '漫画家' })}
        isActive={false}
        onSelect={vi.fn()}
      />
    );

    expect(screen.getByText('はるた')).toBeInTheDocument();
    expect(screen.getByText('漫画家')).toBeInTheDocument();
  });

  it('iconPath があればアイコン画像を表示する', () => {
    render(
      <EntitySuggestionRow
        kind='creator'
        item={suggestion({ name: 'はるた', iconPath: 'creators/1/icon.webp' })}
        isActive={false}
        onSelect={vi.fn()}
      />
    );

    expect(screen.getByRole('img', { name: 'はるた' })).toHaveAttribute(
      'src',
      '/api/media/creators/1/icon?v=icon.webp'
    );
  });

  it('iconPath が無ければ名前の頭文字を表示する', () => {
    render(
      <EntitySuggestionRow
        kind='publisher'
        item={suggestion({ name: 'サンプル出版A' })}
        isActive={false}
        onSelect={vi.fn()}
      />
    );

    expect(screen.queryByRole('img')).not.toBeInTheDocument();
    expect(screen.getByText('サ')).toBeInTheDocument();
  });

  it('matchedAlias があれば「（旧: ○○）」と補足する', () => {
    render(
      <EntitySuggestionRow
        kind='creator'
        item={suggestion({ name: 'やまだたろう' }, 0, 'はるた')}
        isActive={false}
        onSelect={vi.fn()}
      />
    );

    expect(screen.getByText('（旧: はるた）')).toBeInTheDocument();
  });

  it('matchedAlias が無ければ補足を表示しない', () => {
    render(
      <EntitySuggestionRow
        kind='creator'
        item={suggestion({ name: 'はるた' })}
        isActive={false}
        onSelect={vi.fn()}
      />
    );

    expect(screen.queryByText(/旧:/)).not.toBeInTheDocument();
  });

  it('count が 1 以上なら件数バッジを表示する', () => {
    render(
      <EntitySuggestionRow
        kind='creator'
        item={suggestion({ name: 'はるた' }, 12)}
        isActive={false}
        onSelect={vi.fn()}
      />
    );

    expect(screen.getByText('12件')).toBeInTheDocument();
  });

  it('count が 0 なら件数バッジを表示しない', () => {
    render(
      <EntitySuggestionRow
        kind='creator'
        item={suggestion({ name: 'はるた' }, 0)}
        isActive={false}
        onSelect={vi.fn()}
      />
    );

    expect(screen.queryByText(/件$/)).not.toBeInTheDocument();
  });

  it('クリックで onSelect を呼ぶ', async () => {
    const onSelect = vi.fn();
    render(
      <EntitySuggestionRow
        kind='creator'
        item={suggestion({ name: 'はるた' })}
        isActive={false}
        onSelect={onSelect}
      />
    );

    await userEvent.click(screen.getByRole('option'));

    expect(onSelect).toHaveBeenCalledTimes(1);
  });

  it('mousedown を preventDefault する（input のフォーカスが外れて候補が閉じるのを防ぐ）', () => {
    render(
      <EntitySuggestionRow
        kind='creator'
        item={suggestion({ name: 'はるた' })}
        isActive={false}
        onSelect={vi.fn()}
      />
    );

    // dispatchEvent は preventDefault されると false を返す
    expect(fireEvent.mouseDown(screen.getByRole('option'))).toBe(false);
  });

  it('ホバーで onMouseEnter を呼ぶ', async () => {
    const onMouseEnter = vi.fn();
    render(
      <EntitySuggestionRow
        kind='creator'
        item={suggestion({ name: 'はるた' })}
        isActive={false}
        onSelect={vi.fn()}
        onMouseEnter={onMouseEnter}
      />
    );

    await userEvent.hover(screen.getByRole('option'));

    expect(onMouseEnter).toHaveBeenCalled();
  });

  it('isActive の行にはハイライトの class が付く', () => {
    const { rerender } = render(
      <EntitySuggestionRow
        kind='creator'
        item={suggestion({ name: 'はるた' })}
        isActive={false}
        onSelect={vi.fn()}
      />
    );

    expect(screen.getByRole('option')).not.toHaveClass('bg-accent');

    rerender(
      <EntitySuggestionRow
        kind='creator'
        item={suggestion({ name: 'はるた' })}
        isActive={true}
        onSelect={vi.fn()}
      />
    );

    expect(screen.getByRole('option')).toHaveClass('bg-accent');
  });
});
