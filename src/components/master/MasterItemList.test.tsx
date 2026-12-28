import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MasterItemList } from './MasterItemList';

describe('MasterItemList', () => {
  it('isLoading=true のときスピナーが表示される', () => {
    render(
      <MasterItemList isLoading isEmpty={false} search=''>
        <div />
      </MasterItemList>
    );
    expect(screen.getByTestId('loading-spinner')).toBeInTheDocument();
  });

  it('isLoading=true のとき「データがありません」は表示されない', () => {
    render(
      <MasterItemList isLoading isEmpty search=''>
        <div />
      </MasterItemList>
    );
    expect(screen.queryByText('データがありません')).not.toBeInTheDocument();
  });

  it('isEmpty=true かつ search が空のとき「データがありません」が表示される', () => {
    render(
      <MasterItemList isLoading={false} isEmpty search=''>
        <div />
      </MasterItemList>
    );
    expect(screen.getByText('データがありません')).toBeInTheDocument();
  });

  // 既定値を配らない Platform 用に、登録を促す文言へ差し替えられる必要がある
  it('emptyMessage を渡すと既定文言の代わりに表示される', () => {
    render(
      <MasterItemList isLoading={false} isEmpty search='' emptyMessage='まだ登録がありません'>
        <div />
      </MasterItemList>
    );
    expect(screen.getByText('まだ登録がありません')).toBeInTheDocument();
    expect(screen.queryByText('データがありません')).not.toBeInTheDocument();
  });

  it('isEmpty=true かつ search があるとき検索なしメッセージが表示される', () => {
    render(
      <MasterItemList isLoading={false} isEmpty search='テスト'>
        <div />
      </MasterItemList>
    );
    expect(screen.getByText('「テスト」に一致するデータがありません')).toBeInTheDocument();
  });

  it('isEmpty=false のとき children がレンダリングされる', () => {
    render(
      <MasterItemList isLoading={false} isEmpty={false} search=''>
        <div data-testid='child'>item</div>
      </MasterItemList>
    );
    expect(screen.getByTestId('child')).toBeInTheDocument();
  });

  it('hasActiveFilters が true で 0 件のとき「条件に一致するデータがありません」が表示される', () => {
    render(
      <MasterItemList isLoading={false} isEmpty search='' hasActiveFilters>
        <div />
      </MasterItemList>
    );
    expect(screen.getByText('条件に一致するデータがありません')).toBeInTheDocument();
  });

  // 両方効いているときは絞り込み条件側の文言を優先する（今の実装の自然な拡張）
  it('hasActiveFilters が true のとき、検索語があっても条件側の文言を優先する', () => {
    render(
      <MasterItemList isLoading={false} isEmpty search='テスト' hasActiveFilters>
        <div />
      </MasterItemList>
    );
    expect(screen.getByText('条件に一致するデータがありません')).toBeInTheDocument();
    expect(screen.queryByText('「テスト」に一致するデータがありません')).not.toBeInTheDocument();
  });

  it('hasActiveFilters を渡さなければ既存の文言のまま', () => {
    render(
      <MasterItemList isLoading={false} isEmpty search=''>
        <div />
      </MasterItemList>
    );
    expect(screen.getByText('データがありません')).toBeInTheDocument();
  });

  // 行のフォーカス outline（2px + offset 2px）はスクロール容器の overflow で切られる。
  // 容器自身に p-1 -m-1 を持たせ、余白ぶんを描画領域に含める（配置は変わらない）
  it('スクロール容器に p-1 -m-1 が付き、行の outline が切られない', () => {
    render(
      <MasterItemList isLoading={false} isEmpty={false} search=''>
        <div data-testid='child'>item</div>
      </MasterItemList>
    );
    const grid = screen.getByTestId('child').parentElement as HTMLElement;
    const scroller = grid.parentElement as HTMLElement;
    expect(scroller).toHaveClass('overflow-y-auto', 'p-1', '-m-1');
  });
});
