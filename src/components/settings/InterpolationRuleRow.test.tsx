import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { InterpolationRuleRow } from './InterpolationRuleRow';
import { TagDataContext } from '../../contexts/TagDataContext';
import type { ImageInterpolationRule } from '../../types/viewer';
import type { TagSuggestion } from '../../services/api';

const rule: ImageInterpolationRule = {
  tagId: 5,
  tagTitle: 'ドット絵',
  interpolation: 'pixelated'
};

const tag: TagSuggestion = {
  id: 5,
  name: 'ドット絵',
  categoryId: 1,
  primaryParentTitle: 'ジャンル',
  parentIds: [],
  usageCount: 3,
  aliases: []
};

function setup(
  overrides: Partial<React.ComponentProps<typeof InterpolationRuleRow>> = {},
  allTags: TagSuggestion[] = [tag]
) {
  const props = {
    rule,
    index: 1,
    total: 3,
    tag,
    tagsLoaded: true,
    onChange: vi.fn(),
    onDelete: vi.fn(),
    onMoveUp: vi.fn(),
    onMoveDown: vi.fn(),
    ...overrides
  };
  render(
    <TagDataContext.Provider
      value={{
        allTags,
        tagCategories: [],
        isLoaded: true,
        addTagLocal: vi.fn(),
        refresh: vi.fn()
      }}
    >
      <InterpolationRuleRow {...props} />
    </TagDataContext.Provider>
  );
  return { props, user: userEvent.setup() };
}

describe('InterpolationRuleRow', () => {
  it('同名のタグがほかに無ければ、親がいてもタグ名だけを出す', () => {
    setup();
    expect(screen.getByText('ドット絵')).toBeInTheDocument();
  });

  it('同名のタグがほかにあれば、親の名前を添えて見分ける', () => {
    setup({}, [tag, { ...tag, id: 8, primaryParentTitle: '技法' }]);
    expect(screen.getByText('ドット絵 (ジャンル)')).toBeInTheDocument();
  });

  it('タグ取得前（tagsLoaded=false）は「削除済み」と判定せず保存済みの名前を出す', () => {
    // 読み込み中に全行が一瞬「削除済み」になるのを防ぐ
    setup({ tag: undefined, tagsLoaded: false });
    expect(screen.getByText('ドット絵')).toBeInTheDocument();
    expect(screen.queryByText('削除済み')).not.toBeInTheDocument();
  });

  it('タグ取得済みで実体が無いときだけ「削除済み」バッジを出す', () => {
    setup({ tag: undefined, tagsLoaded: true });
    expect(screen.getByText('ドット絵')).toBeInTheDocument();
    expect(screen.getByText('削除済み')).toBeInTheDocument();
  });

  it('先頭行は「上に移動」、末尾行は「下に移動」が無効になる', () => {
    const { unmount } = render(
      <InterpolationRuleRow
        rule={rule}
        index={0}
        total={3}
        tag={tag}
        tagsLoaded
        onChange={vi.fn()}
        onDelete={vi.fn()}
        onMoveUp={vi.fn()}
        onMoveDown={vi.fn()}
      />
    );
    expect(screen.getByRole('button', { name: '上に移動' })).toBeDisabled();
    expect(screen.getByRole('button', { name: '下に移動' })).toBeEnabled();
    unmount();

    render(
      <InterpolationRuleRow
        rule={rule}
        index={2}
        total={3}
        tag={tag}
        tagsLoaded
        onChange={vi.fn()}
        onDelete={vi.fn()}
        onMoveUp={vi.fn()}
        onMoveDown={vi.fn()}
      />
    );
    expect(screen.getByRole('button', { name: '上に移動' })).toBeEnabled();
    expect(screen.getByRole('button', { name: '下に移動' })).toBeDisabled();
  });

  it('↑ / ↓ / 削除でそれぞれのコールバックを呼ぶ', async () => {
    const { props, user } = setup();
    await user.click(screen.getByRole('button', { name: '上に移動' }));
    await user.click(screen.getByRole('button', { name: '下に移動' }));
    await user.click(screen.getByRole('button', { name: '削除' }));
    expect(props.onMoveUp).toHaveBeenCalledTimes(1);
    expect(props.onMoveDown).toHaveBeenCalledTimes(1);
    expect(props.onDelete).toHaveBeenCalledTimes(1);
  });

  it('保存済みの補間が選択状態になっている', () => {
    setup();
    expect(screen.getByRole('radio', { name: 'なし' })).toBeChecked();
    expect(screen.getByRole('radio', { name: '滑らか' })).not.toBeChecked();
  });

  it('補間を切り替えると tagId / tagTitle を保ったまま onChange に渡る', async () => {
    const { props, user } = setup();
    await user.click(screen.getByRole('radio', { name: '滑らか' }));
    expect(props.onChange).toHaveBeenCalledWith({
      tagId: 5,
      tagTitle: 'ドット絵',
      interpolation: 'auto'
    });
  });
});
