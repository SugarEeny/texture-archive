import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { PeopleCardPerson } from '../people/PeopleCard';
import { EntityPickerGrid } from './EntityPickerGrid';

function person(id: number, name: string, contentCount = 3): PeopleCardPerson {
  return {
    id,
    name,
    distinguishingText: null,
    iconPath: null,
    contentCount,
    thumbnails: [
      {
        contentId: id * 100,
        contentTypeId: 'manga',
        thumbnailUrl: `/api/media/${id}/thumbnail`,
        maturityRatingId: null
      }
    ]
  };
}

const PEOPLE = [person(1, 'あかり'), person(2, 'いおり'), person(3, 'うみの', 0)];

describe('EntityPickerGrid', () => {
  it('渡された人物のカードを並べる', () => {
    render(
      <EntityPickerGrid
        kind='creator'
        entities={PEOPLE}
        selectedIds={new Set()}
        onToggle={vi.fn()}
      />
    );

    expect(screen.getByText('あかり')).toBeInTheDocument();
    expect(screen.getByText('いおり')).toBeInTheDocument();
    expect(screen.getByText('うみの')).toBeInTheDocument();
  });

  it('カードをクリックすると onToggle に id を渡す', async () => {
    const onToggle = vi.fn();
    render(
      <EntityPickerGrid
        kind='creator'
        entities={PEOPLE}
        selectedIds={new Set()}
        onToggle={onToggle}
      />
    );

    await userEvent.click(screen.getByText('いおり'));

    expect(onToggle).toHaveBeenCalledWith(2);
  });

  it('選択中のカードにだけチェックバッジを重ねる', () => {
    render(
      <EntityPickerGrid
        kind='creator'
        entities={PEOPLE}
        selectedIds={new Set([2])}
        onToggle={vi.fn()}
      />
    );

    expect(screen.getByLabelText('いおり を選択中')).toBeInTheDocument();
    expect(screen.queryByLabelText('あかり を選択中')).not.toBeInTheDocument();
  });

  it('boundaryAfterId で指定したカードの直後に区切り見出しを1つだけ挟む', () => {
    render(
      <EntityPickerGrid
        kind='creator'
        entities={PEOPLE}
        selectedIds={new Set()}
        onToggle={vi.fn()}
        boundaryAfterId={2}
        boundaryLabel='漫画での実績なし'
      />
    );

    const boundaries = screen.getAllByText('漫画での実績なし');
    expect(boundaries).toHaveLength(1);

    const items = Array.from(screen.getByTestId('entity-picker-grid').children);
    const boundaryIndex = items.findIndex((el) => el.textContent === '漫画での実績なし');
    expect(items[boundaryIndex - 1]).toHaveTextContent('いおり');
    expect(items[boundaryIndex + 1]).toHaveTextContent('うみの');
  });

  it('boundaryAfterId が未指定なら区切り見出しを出さない', () => {
    render(
      <EntityPickerGrid
        kind='creator'
        entities={PEOPLE}
        selectedIds={new Set()}
        onToggle={vi.fn()}
        boundaryLabel='漫画での実績なし'
      />
    );

    expect(screen.queryByText('漫画での実績なし')).not.toBeInTheDocument();
  });

  // カードの大半はサムネ帯なので、ここが無反応だと「押しても反応しない場所が広い」状態になる。
  // モーダル内では作品詳細へ飛ばす必要が無いため、サムネも本体と同じ選択トグルに繋ぐ
  it('サムネイルをクリックすると onToggle にその人物の id を渡す', async () => {
    const onToggle = vi.fn();
    render(
      <EntityPickerGrid
        kind='creator'
        entities={[person(1, 'あかり')]}
        selectedIds={new Set()}
        onToggle={onToggle}
      />
    );

    await userEvent.click(screen.getByAltText(''));

    expect(onToggle).toHaveBeenCalledWith(1);
  });

  it('「もっと見る」をクリックすると onToggle にその人物の id を渡す', async () => {
    const onToggle = vi.fn();
    render(
      <EntityPickerGrid
        kind='creator'
        entities={[person(2, 'いおり')]}
        selectedIds={new Set()}
        onToggle={onToggle}
      />
    );

    await userEvent.click(screen.getByRole('button', { name: 'もっと見る' }));

    expect(onToggle).toHaveBeenCalledWith(2);
  });
});
