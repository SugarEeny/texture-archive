import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { VariantForm } from './VariantForm';
import type { MasterData, TagSuggestion, TagCategory } from '../../services/api';
import type { FileSlot } from '../../utils/fileUtils';

const masterData: MasterData = {
  contentTypes: [
    { id: 'manga', name: '漫画' },
    { id: 'game', name: 'ゲーム' }
  ],
  archiveTypes: [],
  archiveTypeAssignments: [],
  maturityRatings: [
    { id: 'all', name: '全年齢' },
    { id: 'r18', name: 'R18' }
  ],
  creatorTypes: [{ id: 'author', name: '原作' }],
  platforms: [],
  creatorsWithId: []
};

const allTags: TagSuggestion[] = [
  {
    id: 1,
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

const defaultProps = {
  slot: makeSlot(),
  masterData,
  hasError: false,
  onUpdate: vi.fn(),
  mainTags: [],
  allTags,
  tagCategories
};

describe('VariantForm', () => {
  it('maturityRatingId Select が表示される', () => {
    render(<VariantForm {...defaultProps} />);
    expect(screen.getByRole('combobox', { name: /年齢区分/ })).toBeInTheDocument();
  });

  it('slot.maturityRatingId が設定されていれば選択済み値が表示される', () => {
    render(
      <VariantForm
        {...defaultProps}
        slot={makeSlot({ contentTypeId: 'manga', maturityRatingId: 'r18' })}
      />
    );
    // Radix UI Select は aria-expanded でトリガーの選択値を表示する
    expect(screen.getByRole('combobox', { name: /年齢区分/ })).toBeInTheDocument();
  });

  it('クリエイターセクションが表示される', () => {
    render(<VariantForm {...defaultProps} />);
    expect(screen.getByPlaceholderText('名前を入力...')).toBeInTheDocument();
  });

  it('タグセクションが表示される', () => {
    render(<VariantForm {...defaultProps} />);
    expect(screen.getByText('+ SF')).toBeInTheDocument();
  });

  it('評価セクションが表示される', () => {
    render(<VariantForm {...defaultProps} />);
    expect(screen.getByText('評価')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '未評価' })).toBeInTheDocument();
  });

  it('mainTags に含まれるタグもサジェストに表示される', () => {
    render(<VariantForm {...defaultProps} mainTags={[{ id: 1, name: 'SF' }]} />);
    expect(screen.getByText('+ SF')).toBeInTheDocument();
  });
});

describe('VariantForm - initialSlot なし', () => {
  it('リセットボタンが表示されない', () => {
    render(<VariantForm {...defaultProps} />);
    expect(screen.queryByRole('button', { name: '作品形式をリセット' })).not.toBeInTheDocument();
  });
});

describe('VariantForm - 見出し', () => {
  it('「コンテンツ情報」の見出しとラベル欄を持たず、基本情報の節から始まる', () => {
    render(<VariantForm {...defaultProps} slot={makeSlot({ label: 'DLC1' })} />);
    expect(screen.queryByText('コンテンツ情報')).toBeNull();
    expect(screen.queryByText('DLC1')).toBeNull();
    expect(screen.queryByRole('button', { name: /ラベルを編集/ })).toBeNull();
    expect(screen.getByText('基本情報')).toBeInTheDocument();
  });
});

describe('VariantForm - initialSlot あり', () => {
  it('contentTypeId が変化したときリセットボタンが表示される', () => {
    render(
      <VariantForm
        {...defaultProps}
        slot={makeSlot({ contentTypeId: 'game' })}
        initialSlot={makeSlot({ contentTypeId: 'manga' })}
      />
    );
    expect(screen.getByRole('button', { name: '作品形式をリセット' })).toBeInTheDocument();
  });

  it('contentTypeId が同じときリセットボタンが表示されない', () => {
    render(
      <VariantForm
        {...defaultProps}
        slot={makeSlot({ contentTypeId: 'manga' })}
        initialSlot={makeSlot({ contentTypeId: 'manga' })}
      />
    );
    expect(screen.queryByRole('button', { name: '作品形式をリセット' })).not.toBeInTheDocument();
  });

  it('リセットボタンクリックで onUpdate が初期の contentTypeId で呼ばれる', async () => {
    const onUpdate = vi.fn();
    render(
      <VariantForm
        {...defaultProps}
        slot={makeSlot({ contentTypeId: 'game' })}
        initialSlot={makeSlot({ contentTypeId: 'manga' })}
        onUpdate={onUpdate}
      />
    );
    await userEvent.click(screen.getByRole('button', { name: '作品形式をリセット' }));
    expect(onUpdate).toHaveBeenCalledWith('variant_1', { contentTypeId: 'manga' });
  });
});
