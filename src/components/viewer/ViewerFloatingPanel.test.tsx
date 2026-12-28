import { describe, it, expect } from 'vitest';
import { render } from '@testing-library/react';
import { ViewerFloatingPanel } from './ViewerFloatingPanel';

describe('ViewerFloatingPanel', () => {
  it('visible=true のとき pointer-events-auto クラスが付く', () => {
    const { container } = render(<ViewerFloatingPanel visible>コンテンツ</ViewerFloatingPanel>);
    expect(container.firstChild).toHaveClass('pointer-events-auto');
  });

  it('visible=false のとき pointer-events-none クラスが付く', () => {
    const { container } = render(
      <ViewerFloatingPanel visible={false}>コンテンツ</ViewerFloatingPanel>
    );
    expect(container.firstChild).toHaveClass('pointer-events-none');
  });

  describe('通常モード（compact 未指定）', () => {
    it('bottom-[calc(2rem+var(--viewer-safe-bottom))] クラスが付く', () => {
      const { container } = render(<ViewerFloatingPanel visible>コンテンツ</ViewerFloatingPanel>);
      expect(container.firstChild).toHaveClass('bottom-[calc(2rem+var(--viewer-safe-bottom))]');
    });

    it('w-[calc(100%-2rem)] クラスが付く', () => {
      const { container } = render(<ViewerFloatingPanel visible>コンテンツ</ViewerFloatingPanel>);
      expect(container.firstChild).toHaveClass('w-[calc(100%-2rem)]');
    });

    it('style.bottom は設定されない', () => {
      const { container } = render(<ViewerFloatingPanel visible>コンテンツ</ViewerFloatingPanel>);
      const el = container.firstChild as HTMLElement;
      expect(el.style.bottom).toBeFalsy();
    });
  });

  describe('compact モード', () => {
    it('compact=true のとき style.bottom が設定される（FLOATING_COMPACT_EDGE_GAP）', () => {
      const { container } = render(
        <ViewerFloatingPanel visible compact>
          コンテンツ
        </ViewerFloatingPanel>
      );
      const el = container.firstChild as HTMLElement;
      // FLOATING_COMPACT_EDGE_GAP を inline style で適用（JSDOM は max() の引数を変換するため toBeTruthy で検証）
      expect(el.style.bottom).toBeTruthy();
    });

    it('compact=true のとき style.width が設定される（FLOATING_COMPACT_WIDTH）', () => {
      const { container } = render(
        <ViewerFloatingPanel visible compact>
          コンテンツ
        </ViewerFloatingPanel>
      );
      const el = container.firstChild as HTMLElement;
      expect(el.style.width).toBeTruthy();
    });

    it('compact=true のとき通常の bottom クラスは付かない', () => {
      const { container } = render(
        <ViewerFloatingPanel visible compact>
          コンテンツ
        </ViewerFloatingPanel>
      );
      expect(container.firstChild).not.toHaveClass('bottom-[calc(2rem+var(--viewer-safe-bottom))]');
    });
  });

  // ミニプレイヤーのキューは anchor='container' でパネル面を基準に上へ開く。経路に relative が
  // 入ると基準がそこへ移り、パネル自身の行を隠す配置（トリガー基準）へ戻ってしまう
  it('子からルートまでの経路に relative を挟まない（anchor=container の基準がパネル面になる契約）', () => {
    const { container, getByTestId } = render(
      <ViewerFloatingPanel visible above={<div>帯</div>}>
        <div data-testid='child'>コンテンツ</div>
      </ViewerFloatingPanel>
    );
    const root = container.firstChild as HTMLElement;
    const chain: HTMLElement[] = [];
    for (
      let el = getByTestId('child').parentElement;
      el && el !== container;
      el = el.parentElement
    ) {
      chain.push(el);
    }
    expect(chain).toContain(root);
    expect(chain.some((el) => el.classList.contains('@container'))).toBe(true);
    for (const el of chain) expect(el).not.toHaveClass('relative');
  });
});
