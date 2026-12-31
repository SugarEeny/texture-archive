import { useEffect } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MasterVirtualItemList } from './MasterVirtualItemList';

// VirtuosoGrid は jsdom で動かない。先頭の 2 件だけを描き、渡された List をそのまま使う
vi.mock('react-virtuoso', () => ({
  VirtuosoGrid: ({
    totalCount,
    itemContent,
    computeItemKey,
    components: { List },
    readyStateChanged
  }: {
    totalCount: number;
    itemContent: (index: number) => React.ReactNode;
    computeItemKey: (index: number) => React.Key;
    components: { List: React.ComponentType<React.HTMLAttributes<HTMLDivElement>> };
    readyStateChanged: (ready: boolean) => void;
  }) => {
    useEffect(() => readyStateChanged(true), [readyStateChanged]);
    return (
      <List data-testid='grid'>
        {Array.from({ length: Math.min(totalCount, 2) }, (_, i) => (
          <div key={computeItemKey(i)} data-key={computeItemKey(i)}>
            {itemContent(i)}
          </div>
        ))}
      </List>
    );
  }
}));

const TAGS = ['制服', '水着', '浴衣'].map((name, i) => ({ id: i + 10, name }));

const list = (props: Partial<Parameters<typeof MasterVirtualItemList<(typeof TAGS)[0]>>[0]>) => (
  <MasterVirtualItemList
    items={TAGS}
    keyOf={(tag) => tag.id}
    renderItem={(tag) => <span>{tag.name}</span>}
    isLoading={false}
    search=''
    {...props}
  />
);

describe('MasterVirtualItemList', () => {
  it('仮想スクロールが求めた行だけを、項目の id を鍵にして描く', () => {
    render(list({}));
    expect(screen.getByText('制服').parentElement).toHaveAttribute('data-key', '10');
    expect(screen.getByText('水着')).toBeVisible();
    expect(screen.queryByText('浴衣')).not.toBeInTheDocument();
  });

  it('読み直しの間も一覧を残す（消すとスクロール位置が先頭に戻る）', () => {
    const { rerender } = render(list({}));
    const grid = screen.getByTestId('grid');
    rerender(list({ isLoading: true }));
    expect(screen.getByTestId('grid')).toBe(grid);
    expect(screen.queryByTestId('loading-spinner')).not.toBeInTheDocument();
  });

  it('最初の読み込み中はスピナー、0 件なら理由を出す', () => {
    const { rerender } = render(list({ items: [], isLoading: true }));
    expect(screen.getByTestId('loading-spinner')).toBeInTheDocument();
    rerender(list({ items: [], search: 'あ' }));
    expect(screen.getByText('「あ」に一致するデータがありません')).toBeInTheDocument();
    rerender(list({ items: [], search: 'あ', hasActiveFilters: true }));
    expect(screen.getByText('条件に一致するデータがありません')).toBeInTheDocument();
  });
});
