import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { InterpolationRuleAddDialog } from './InterpolationRuleAddDialog';
import { TagDataProvider } from '../../contexts/TagDataProvider';

vi.mock('../../services/api', () => ({
  api: {
    getAllTags: vi.fn(),
    getTagCategories: vi.fn()
  }
}));

import { api } from '../../services/api';

const TAGS = [
  {
    id: 5,
    name: 'ドット絵',
    categoryId: 1,
    primaryParentTitle: 'ジャンル',
    parentIds: [],
    usageCount: 3,
    aliases: []
  },
  {
    id: 6,
    name: '写真',
    categoryId: 1,
    primaryParentTitle: null,
    parentIds: [],
    usageCount: 10,
    aliases: []
  }
];

function setup(disabledTagIds: number[] = []) {
  const onAdd = vi.fn();
  const onOpenChange = vi.fn();
  render(
    <TagDataProvider>
      <InterpolationRuleAddDialog
        open
        onOpenChange={onOpenChange}
        disabledTagIds={disabledTagIds}
        onAdd={onAdd}
      />
    </TagDataProvider>
  );
  return { onAdd, onOpenChange, user: userEvent.setup() };
}

describe('InterpolationRuleAddDialog', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(api.getAllTags).mockResolvedValue(TAGS);
    vi.mocked(api.getTagCategories).mockResolvedValue([
      { id: 1, name: 'ジャンル', autoSplit: false }
    ]);
  });

  it('タグは使用数の多い順に並べる', async () => {
    setup();
    // 使用数10の「写真」が先に来る
    const buttons = await screen.findAllByRole('button', { name: /写真|ドット絵/ });
    expect(buttons.map((b) => b.textContent)).toEqual(['写真', 'ドット絵']);
  });

  it('追加とキャンセルは、スクロールする本文の外に置く', () => {
    setup();
    const body = screen.getByTestId('modal-scroll-body');
    for (const name of ['追加', 'キャンセル'])
      expect(body).not.toContainElement(screen.getByRole('button', { name }));
  });

  it('すでにルールがあるタグは選べない（disabled）', async () => {
    setup([5]);
    expect(await screen.findByRole('button', { name: 'ドット絵' })).toBeDisabled();
    expect(screen.getByRole('button', { name: '写真' })).toBeEnabled();
  });

  it('タグを選ぶまで「追加」は押せない', async () => {
    const { user } = setup();
    const submit = screen.getByRole('button', { name: '追加' });
    expect(submit).toBeDisabled();
    await user.click(await screen.findByRole('button', { name: '写真' }));
    expect(submit).toBeEnabled();
  });

  it('同名のタグがあれば親の名前を添え、tagTitle もその名前で渡す', async () => {
    vi.mocked(api.getAllTags).mockResolvedValue([
      ...TAGS,
      { ...TAGS[0], id: 8, primaryParentTitle: '技法' }
    ]);
    const { user, onAdd } = setup();
    await user.click(await screen.findByRole('button', { name: 'ドット絵 (ジャンル)' }));
    await user.click(screen.getByRole('radio', { name: '滑らか' }));
    await user.click(screen.getByRole('button', { name: '追加' }));
    expect(onAdd).toHaveBeenCalledWith({
      tagId: 5,
      tagTitle: 'ドット絵 (ジャンル)',
      interpolation: 'auto'
    });
  });

  it('追加すると閉じる', async () => {
    const { user, onOpenChange } = setup();
    await user.click(await screen.findByRole('button', { name: '写真' }));
    await user.click(screen.getByRole('button', { name: '追加' }));
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it('キャンセルで閉じ、onAdd は呼ばれない', async () => {
    const { user, onOpenChange, onAdd } = setup();
    await user.click(await screen.findByRole('button', { name: '写真' }));
    await user.click(screen.getByRole('button', { name: 'キャンセル' }));
    expect(onOpenChange).toHaveBeenCalledWith(false);
    expect(onAdd).not.toHaveBeenCalled();
  });
});
