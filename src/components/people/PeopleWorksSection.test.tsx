import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import type { Content, SortState } from '../../types/ui';

vi.mock('../contents/ContentList', () => ({
  default: ({
    products,
    isLoading,
    hasMore,
    layout
  }: {
    products: Content[];
    isLoading?: boolean;
    hasMore?: boolean;
    layout?: string;
  }) => (
    <div
      data-testid='content-list-stub'
      data-count={products.length}
      data-loading={isLoading ? 'true' : 'false'}
      data-has-more={hasMore ? 'true' : 'false'}
      data-layout={layout}
    />
  )
}));

import { PeopleWorksSection } from './PeopleWorksSection';

const makeContent = (id: number): Content =>
  ({ id, title: `作品${id}`, type: 'manga', tags: [], creatorList: [] }) as unknown as Content;

// useCardVariantModal が useNavigate を使うため Router でラップする
function renderWithRouter(ui: React.ReactElement) {
  return render(<MemoryRouter>{ui}</MemoryRouter>);
}

describe('PeopleWorksSection', () => {
  it('products を ContentList へ渡す', () => {
    renderWithRouter(
      <PeopleWorksSection
        products={[makeContent(1), makeContent(2)]}
        isLoading={false}
        hasMore={false}
        loadMore={vi.fn()}
        sortState={[]}
        onSortStateChange={vi.fn()}
      />
    );
    const stub = screen.getByTestId('content-list-stub');
    expect(stub).toHaveAttribute('data-count', '2');
  });

  it('isLoading / hasMore を ContentList へ渡す', () => {
    renderWithRouter(
      <PeopleWorksSection
        products={[]}
        isLoading
        hasMore
        loadMore={vi.fn()}
        sortState={[]}
        onSortStateChange={vi.fn()}
      />
    );
    const stub = screen.getByTestId('content-list-stub');
    expect(stub).toHaveAttribute('data-loading', 'true');
    expect(stub).toHaveAttribute('data-has-more', 'true');
  });

  // 一番下までスクロールしたとき最終行が画面下端に張り付かないよう、一覧の直上に
  // 余白付きの高さ自動ラッパーを挟む（Virtuoso は customScrollParent に対して
  // 自然高で描画されるため、高さ固定の flex 親へ padding を付けてもスクロール範囲は伸びない）
  it('作品一覧の直上のラッパーが下余白を持つ', () => {
    renderWithRouter(
      <PeopleWorksSection
        products={[makeContent(1)]}
        isLoading={false}
        hasMore={false}
        loadMore={vi.fn()}
        sortState={[]}
        onSortStateChange={vi.fn()}
      />
    );
    const wrapper = screen.getByTestId('content-list-stub').parentElement;
    expect(wrapper?.className ?? '').toContain('pb-[calc(1.25rem+env(safe-area-inset-bottom))]');
  });

  it('並び替えセレクトで選択すると onSortStateChange が呼ばれる', async () => {
    const onSortStateChange = vi.fn();
    renderWithRouter(
      <PeopleWorksSection
        products={[]}
        isLoading={false}
        hasMore={false}
        loadMore={vi.fn()}
        sortState={[]}
        onSortStateChange={onSortStateChange}
      />
    );
    await userEvent.click(screen.getByRole('combobox'));
    await userEvent.click(screen.getByText('タイトル順'));
    expect(onSortStateChange).toHaveBeenCalledWith([{ field: 'title', order: 'asc' }]);
  });

  it('現在の sortState に応じたラベルを表示する', () => {
    const sortState: SortState = [{ field: 'title', order: 'asc' }];
    renderWithRouter(
      <PeopleWorksSection
        products={[]}
        isLoading={false}
        hasMore={false}
        loadMore={vi.fn()}
        sortState={sortState}
        onSortStateChange={vi.fn()}
      />
    );
    expect(screen.getByText('タイトル順')).toBeInTheDocument();
  });

  // 「発売」表記は購入ページ以外に不自然（承認済みで「リリース」へ変更）。
  // 中立語の定数（NEUTRAL_RELEASE_DATE_LABEL='リリース日'）から動詞形を組み立てる
  it('日付の並び替えは「リリースが新しい順 / 古い順」と出す（「発売」ではない）', async () => {
    renderWithRouter(
      <PeopleWorksSection
        products={[]}
        isLoading={false}
        hasMore={false}
        loadMore={vi.fn()}
        sortState={[]}
        onSortStateChange={vi.fn()}
      />
    );
    await userEvent.click(screen.getByRole('combobox'));
    expect(screen.getByText('リリースが新しい順')).toBeInTheDocument();
    expect(screen.getByText('リリースが古い順')).toBeInTheDocument();
    expect(screen.queryByText(/発売/)).not.toBeInTheDocument();
  });

  describe('表示形式トグル / toolbarStart', () => {
    const base = {
      products: [makeContent(1)],
      isLoading: false,
      hasMore: false,
      loadMore: vi.fn(),
      sortState: [] as SortState,
      onSortStateChange: vi.fn()
    };

    it('layout と onLayoutChange が両方あるときだけトグルを出し、ContentList へ layout を渡す', () => {
      renderWithRouter(<PeopleWorksSection {...base} layout='gallery' onLayoutChange={vi.fn()} />);
      expect(screen.getByRole('button', { name: 'ギャラリー表示' })).toHaveAttribute(
        'aria-pressed',
        'true'
      );
      expect(screen.getByTestId('content-list-stub')).toHaveAttribute('data-layout', 'gallery');
    });

    it('トグルを押すと onLayoutChange が呼ばれる', async () => {
      const onLayoutChange = vi.fn();
      renderWithRouter(
        <PeopleWorksSection {...base} layout='card' onLayoutChange={onLayoutChange} />
      );
      await userEvent.click(screen.getByRole('button', { name: 'ギャラリー表示' }));
      expect(onLayoutChange).toHaveBeenCalledWith('gallery');
    });

    it('片方だけではトグルを出さず、layout も渡さない', () => {
      renderWithRouter(<PeopleWorksSection {...base} layout='gallery' />);
      expect(screen.queryByRole('button', { name: 'カード表示' })).not.toBeInTheDocument();
      expect(screen.getByTestId('content-list-stub')).not.toHaveAttribute('data-layout');
    });

    it('toolbarStart がツールバー行の左端に描かれる', () => {
      renderWithRouter(<PeopleWorksSection {...base} toolbarStart={<span>役割チップ</span>} />);
      expect(screen.getByText('役割チップ')).toBeInTheDocument();
      expect(screen.getByText('役割チップ').parentElement?.className).toContain('flex-1');
    });

    it('3 つとも無ければ従来どおり右寄せのみでトグルは無い', () => {
      renderWithRouter(<PeopleWorksSection {...base} />);
      expect(screen.queryByRole('button', { name: 'カード表示' })).not.toBeInTheDocument();
      expect(screen.getByRole('combobox').parentElement?.className).toBe('flex justify-end');
    });
  });
});
