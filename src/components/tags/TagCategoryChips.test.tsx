import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { TagCategoryChips } from './TagCategoryChips';

const categories = [
  { id: 1, name: 'キャラ' },
  { id: 2, name: 'ジャンル' },
  { id: 3, name: '空カテゴリ' }
];
const counts = new Map<number | null, number>([
  [1, 5],
  [2, 3],
  [null, 2]
]);

function setup(value: number | null | undefined = undefined) {
  const onChange = vi.fn();
  render(
    <TagCategoryChips
      categories={categories}
      counts={counts}
      total={10}
      value={value}
      onChange={onChange}
    />
  );
  return { onChange };
}

describe('TagCategoryChips', () => {
  it('すべて / 各カテゴリ / 未分類を件数付きで並べる。件数 0 のカテゴリは出さない', () => {
    setup();
    expect(screen.getByRole('button', { name: /すべて.*10/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /キャラ.*5/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /ジャンル.*3/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /未分類.*2/ })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /空カテゴリ/ })).toBeNull();
  });

  it('未分類が 0 件なら未分類は出さない', () => {
    render(
      <TagCategoryChips
        categories={categories}
        counts={new Map([[1, 5]])}
        total={5}
        value={undefined}
        onChange={vi.fn()}
      />
    );
    expect(screen.queryByRole('button', { name: /未分類/ })).toBeNull();
  });

  it('選択中のチップは aria-pressed', () => {
    setup(2);
    expect(screen.getByRole('button', { name: /ジャンル/ })).toHaveAttribute(
      'aria-pressed',
      'true'
    );
    expect(screen.getByRole('button', { name: /すべて/ })).toHaveAttribute('aria-pressed', 'false');
  });

  it('押すと onChange へ undefined（すべて）/ id / null（未分類）を渡す', async () => {
    const { onChange } = setup(1);
    await userEvent.click(screen.getByRole('button', { name: /すべて/ }));
    expect(onChange).toHaveBeenLastCalledWith(undefined);
    await userEvent.click(screen.getByRole('button', { name: /ジャンル/ }));
    expect(onChange).toHaveBeenLastCalledWith(2);
    await userEvent.click(screen.getByRole('button', { name: /未分類/ }));
    expect(onChange).toHaveBeenLastCalledWith(null);
  });

  it('SP 用に横スクロールできる', () => {
    setup();
    expect(screen.getByTestId('tag-category-chips-scroll').className).toContain('overflow-x-auto');
  });
});
