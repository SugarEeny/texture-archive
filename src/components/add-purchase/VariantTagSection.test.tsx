import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { VariantTagSection } from './VariantTagSection';
import type { TagSuggestion, TagCategory } from '../../services/api';
import type { FileSlot } from '../../utils/fileUtils';

const allTags: TagSuggestion[] = [
  {
    id: 1,
    name: '漫画',
    categoryId: null,
    primaryParentTitle: null,
    parentIds: [],
    usageCount: 5,
    aliases: []
  },
  {
    id: 2,
    name: 'ゲーム',
    categoryId: null,
    primaryParentTitle: null,
    parentIds: [],
    usageCount: 3,
    aliases: []
  },
  {
    id: 3,
    name: 'SF',
    categoryId: null,
    primaryParentTitle: null,
    parentIds: [],
    usageCount: 1,
    aliases: []
  }
];
const tagCategories: TagCategory[] = [];

const makeSlot = (overrides?: Partial<FileSlot>): FileSlot => ({
  id: 'variant_1',
  type: 'variant',
  files: [],
  label: '',
  contentTypeId: '',
  ...overrides
});

describe('VariantTagSection', () => {
  it('選択済みの variant tags をバッジ表示する', () => {
    render(
      <VariantTagSection
        slot={makeSlot({ tags: [{ id: 1, name: '漫画' }] })}
        allTags={allTags}
        tagCategories={tagCategories}
        mainTags={[]}
        onUpdate={vi.fn()}
      />
    );
    expect(screen.getByText('漫画')).toBeInTheDocument();
  });

  it('タグクリックで onUpdate が呼ばれる', async () => {
    const onUpdate = vi.fn();
    render(
      <VariantTagSection
        slot={makeSlot({ tags: [] })}
        allTags={allTags}
        tagCategories={tagCategories}
        mainTags={[]}
        onUpdate={onUpdate}
      />
    );
    await userEvent.click(screen.getByText('+ 漫画'));
    expect(onUpdate).toHaveBeenCalledWith('variant_1', {
      tags: [{ id: 1, name: '漫画', primaryParentTitle: null }]
    });
  });

  it('mainTags に含まれるタグもサジェストに表示される', () => {
    render(
      <VariantTagSection
        slot={makeSlot({ tags: [] })}
        allTags={allTags}
        tagCategories={tagCategories}
        mainTags={[{ id: 2, name: 'ゲーム' }]}
        onUpdate={vi.fn()}
      />
    );
    expect(screen.getByText('+ ゲーム')).toBeInTheDocument();
    expect(screen.getByText('+ 漫画')).toBeInTheDocument();
  });

  it('mainTags が存在する場合「メインと同じタグを設定」ボタンが表示される', () => {
    const onUpdate = vi.fn();
    render(
      <VariantTagSection
        slot={makeSlot({ tags: [] })}
        allTags={allTags}
        tagCategories={tagCategories}
        mainTags={[{ id: 2, name: 'ゲーム' }]}
        onUpdate={onUpdate}
      />
    );
    expect(screen.getByText('メインと同じタグを設定')).toBeInTheDocument();
  });

  it('「メインと同じタグを設定」クリックで onUpdate が呼ばれる', async () => {
    const onUpdate = vi.fn();
    render(
      <VariantTagSection
        slot={makeSlot({ tags: [] })}
        allTags={allTags}
        tagCategories={tagCategories}
        mainTags={[{ id: 2, name: 'ゲーム' }]}
        onUpdate={onUpdate}
      />
    );
    await userEvent.click(screen.getByText('メインと同じタグを設定'));
    expect(onUpdate).toHaveBeenCalledWith('variant_1', { tags: [{ id: 2, name: 'ゲーム' }] });
  });

  it('mainTags が空の場合「メインと同じタグを設定」ボタンは表示されない', () => {
    render(
      <VariantTagSection
        slot={makeSlot({ tags: [] })}
        allTags={allTags}
        tagCategories={tagCategories}
        mainTags={[]}
        onUpdate={vi.fn()}
      />
    );
    expect(screen.queryByText('メインと同じタグを設定')).not.toBeInTheDocument();
  });

  it('バッジの × クリックでタグが削除される', async () => {
    const onUpdate = vi.fn();
    render(
      <VariantTagSection
        slot={makeSlot({
          tags: [
            { id: 1, name: '漫画' },
            { id: 2, name: 'ゲーム' }
          ]
        })}
        allTags={allTags}
        tagCategories={tagCategories}
        mainTags={[]}
        onUpdate={onUpdate}
      />
    );
    await userEvent.click(screen.getByLabelText('漫画 を削除'));
    expect(onUpdate).toHaveBeenCalledWith('variant_1', { tags: [{ id: 2, name: 'ゲーム' }] });
  });

  it('既に選択済みのタグはサジェストに表示されない', () => {
    render(
      <VariantTagSection
        slot={makeSlot({ tags: [{ id: 3, name: 'SF' }] })}
        allTags={allTags}
        tagCategories={tagCategories}
        mainTags={[]}
        onUpdate={vi.fn()}
      />
    );
    expect(screen.queryByText('+ SF')).not.toBeInTheDocument();
  });
});
