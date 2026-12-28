import { describe, it, expect, vi } from 'vitest';
import { render, screen, act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { TagFilterModal } from './TagFilterModal';
import type { TagCategoryWithCount } from '@/services/api';

const mockCategories: TagCategoryWithCount[] = [
  { id: 1, name: 'キャラクター', tagCount: 2 },
  { id: 2, name: 'ジャンル', tagCount: 0 }
];

// name 逆順で渡して昇順確認用
const reversedCategories: TagCategoryWithCount[] = [
  { id: 2, name: 'ジャンル', tagCount: 5 },
  { id: 1, name: 'キャラクター', tagCount: 3 }
];

describe('TagFilterModal', () => {
  it('open=false のときは何も表示されない', async () => {
    await act(async () => {
      render(
        <TagFilterModal
          open={false}
          onOpenChange={vi.fn()}
          categories={mockCategories}
          selectedCategory={undefined}
          adultFilter={null}
          onAdultChange={vi.fn()}
          onSelect={vi.fn()}
        />
      );
    });
    expect(screen.queryByRole('button', { name: 'すべて' })).not.toBeInTheDocument();
  });

  it('「すべて」「未分類」とカテゴリー名が表示される', async () => {
    await act(async () => {
      render(
        <TagFilterModal
          open={true}
          onOpenChange={vi.fn()}
          categories={mockCategories}
          selectedCategory={undefined}
          adultFilter={null}
          onAdultChange={vi.fn()}
          onSelect={vi.fn()}
        />
      );
    });
    expect(screen.getByRole('button', { name: 'すべて' })).toBeInTheDocument();
    expect(screen.getByText('未分類')).toBeInTheDocument();
    expect(screen.getByText('キャラクター')).toBeInTheDocument();
    expect(screen.getByText('ジャンル')).toBeInTheDocument();
  });

  it('「すべて」を選択すると onSelect(undefined) が呼ばれる', async () => {
    const onSelect = vi.fn();
    await act(async () => {
      render(
        <TagFilterModal
          open={true}
          onOpenChange={vi.fn()}
          categories={mockCategories}
          selectedCategory={1}
          adultFilter={null}
          onAdultChange={vi.fn()}
          onSelect={onSelect}
        />
      );
    });
    await userEvent.click(screen.getByRole('button', { name: 'すべて' }));
    expect(onSelect).toHaveBeenCalledWith(undefined);
  });

  it('「未分類」を選択すると onSelect(null) が呼ばれる', async () => {
    const onSelect = vi.fn();
    await act(async () => {
      render(
        <TagFilterModal
          open={true}
          onOpenChange={vi.fn()}
          categories={mockCategories}
          selectedCategory={undefined}
          adultFilter={null}
          onAdultChange={vi.fn()}
          onSelect={onSelect}
        />
      );
    });
    await userEvent.click(screen.getByText('未分類'));
    expect(onSelect).toHaveBeenCalledWith(null);
  });

  it('カテゴリーを選択すると onSelect(id) が呼ばれる', async () => {
    const onSelect = vi.fn();
    await act(async () => {
      render(
        <TagFilterModal
          open={true}
          onOpenChange={vi.fn()}
          categories={mockCategories}
          selectedCategory={undefined}
          adultFilter={null}
          onAdultChange={vi.fn()}
          onSelect={onSelect}
        />
      );
    });
    await userEvent.click(screen.getByText('キャラクター'));
    expect(onSelect).toHaveBeenCalledWith(1);
  });

  it('選択後に onOpenChange(false) が呼ばれる', async () => {
    const onOpenChange = vi.fn();
    await act(async () => {
      render(
        <TagFilterModal
          open={true}
          onOpenChange={onOpenChange}
          categories={mockCategories}
          selectedCategory={undefined}
          adultFilter={null}
          onAdultChange={vi.fn()}
          onSelect={vi.fn()}
        />
      );
    });
    await userEvent.click(screen.getByText('キャラクター'));
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it('検索入力でカテゴリーが絞り込まれ、「すべて」「未分類」は残る', async () => {
    await act(async () => {
      render(
        <TagFilterModal
          open={true}
          onOpenChange={vi.fn()}
          categories={mockCategories}
          selectedCategory={undefined}
          adultFilter={null}
          onAdultChange={vi.fn()}
          onSelect={vi.fn()}
        />
      );
    });
    await userEvent.type(screen.getByRole('textbox', { name: 'カテゴリーを検索' }), 'キャラ');
    expect(screen.getByText('キャラクター')).toBeInTheDocument();
    expect(screen.queryByText('ジャンル')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'すべて' })).toBeInTheDocument();
    expect(screen.getByText('未分類')).toBeInTheDocument();
  });

  it('各カテゴリー行に使用件数（tagCount）が表示される', async () => {
    await act(async () => {
      render(
        <TagFilterModal
          open={true}
          onOpenChange={vi.fn()}
          categories={mockCategories}
          selectedCategory={undefined}
          adultFilter={null}
          onAdultChange={vi.fn()}
          onSelect={vi.fn()}
        />
      );
    });
    // キャラクター行: tagCount=2, ジャンル行: tagCount=0
    const items = screen.getAllByRole('listitem');
    expect(
      items.find((el) => el.textContent?.includes('キャラクター') && el.textContent?.includes('2'))
    ).toBeTruthy();
    expect(
      items.find((el) => el.textContent?.includes('ジャンル') && el.textContent?.includes('0'))
    ).toBeTruthy();
  });

  it('検索語に該当するカテゴリーがないとき空状態メッセージが出る', async () => {
    await act(async () => {
      render(
        <TagFilterModal
          open={true}
          onOpenChange={vi.fn()}
          categories={mockCategories}
          selectedCategory={undefined}
          adultFilter={null}
          onAdultChange={vi.fn()}
          onSelect={vi.fn()}
        />
      );
    });
    await userEvent.type(screen.getByRole('textbox', { name: 'カテゴリーを検索' }), 'zzz');
    expect(screen.getByText('該当するカテゴリーがありません')).toBeInTheDocument();
  });

  it('カテゴリーは name 昇順で表示される', async () => {
    await act(async () => {
      render(
        <TagFilterModal
          open={true}
          onOpenChange={vi.fn()}
          categories={reversedCategories}
          selectedCategory={undefined}
          adultFilter={null}
          onAdultChange={vi.fn()}
          onSelect={vi.fn()}
        />
      );
    });
    const items = screen.getAllByRole('listitem');
    const names = items.map((el) => el.textContent?.trim() ?? '');
    const キャラIdx = names.findIndex((t) => t.includes('キャラクター'));
    const ジャンルIdx = names.findIndex((t) => t.includes('ジャンル'));
    // キャラクター < ジャンル (ja 昇順)
    expect(キャラIdx).toBeLessThan(ジャンルIdx);
  });

  it('成人向けの段（すべて / あり / なし）に現在値が選ばれ、選ぶと onAdultChange が呼ばれモーダルは閉じない', async () => {
    const onAdultChange = vi.fn();
    const onOpenChange = vi.fn();
    await act(async () => {
      render(
        <TagFilterModal
          open={true}
          onOpenChange={onOpenChange}
          categories={mockCategories}
          selectedCategory={undefined}
          adultFilter='no'
          onAdultChange={onAdultChange}
          onSelect={vi.fn()}
        />
      );
    });
    const group = screen.getByRole('radiogroup', { name: '成人向け' });
    expect(Array.from(group.querySelectorAll('[role=radio]')).map((r) => r.textContent)).toEqual([
      'すべて',
      'あり',
      'なし'
    ]);
    expect(screen.getByRole('radio', { name: 'なし' })).toHaveAttribute('aria-checked', 'true');
    await userEvent.click(screen.getByRole('radio', { name: 'あり' }));
    expect(onAdultChange).toHaveBeenCalledWith('yes');
    await userEvent.click(screen.getByRole('radio', { name: 'すべて' }));
    expect(onAdultChange).toHaveBeenCalledWith(null);
    expect(onOpenChange).not.toHaveBeenCalled();
  });
});
