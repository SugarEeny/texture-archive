import { describe, it, expect, vi } from 'vitest';
import { act, render, screen, fireEvent } from '@testing-library/react';
import { ViewerListModal } from './ViewerListModal';

const tabs = [
  { key: 'pages', label: 'ページ', count: 34, content: <div>ページ一覧コンテンツ</div> },
  { key: 'bookmarks', label: 'ブックマーク', count: 3, content: <div>ブックマークコンテンツ</div> }
];

describe('ViewerListModal', () => {
  it('open=true のときタイトル「ギャラリー」を表示する', () => {
    render(
      <ViewerListModal
        open={true}
        onOpenChange={vi.fn()}
        tabs={tabs}
        activeTab='pages'
        onTabChange={vi.fn()}
      />
    );
    expect(screen.getByText('ギャラリー')).toBeInTheDocument();
  });

  it('open=false のときモーダルが表示されない', () => {
    render(
      <ViewerListModal
        open={false}
        onOpenChange={vi.fn()}
        tabs={tabs}
        activeTab='pages'
        onTabChange={vi.fn()}
      />
    );
    expect(screen.queryByText('ギャラリー')).not.toBeInTheDocument();
  });

  it('タブ名と件数を別々に表示する（件数は丸バッジ）', () => {
    render(
      <ViewerListModal
        open={true}
        onOpenChange={vi.fn()}
        tabs={tabs}
        activeTab='pages'
        onTabChange={vi.fn()}
      />
    );
    expect(screen.getByRole('tab', { name: /ページ/ })).toBeInTheDocument();
    expect(screen.getByText('34').className).toContain('rounded-full');
    expect(screen.getByRole('tab', { name: /ブックマーク/ })).toBeInTheDocument();
    expect(screen.getByText('3').className).toContain('rounded-full');
  });

  it('count なしのタブはラベルのみ表示する', () => {
    const tabsNoCount = [{ key: 'pages', label: 'ページ', content: <div /> }];
    render(
      <ViewerListModal
        open={true}
        onOpenChange={vi.fn()}
        tabs={tabsNoCount}
        activeTab='pages'
        onTabChange={vi.fn()}
      />
    );
    expect(screen.getByRole('tab', { name: 'ページ' })).toBeInTheDocument();
  });

  it('activeTab のコンテンツを表示する', () => {
    render(
      <ViewerListModal
        open={true}
        onOpenChange={vi.fn()}
        tabs={tabs}
        activeTab='pages'
        onTabChange={vi.fn()}
      />
    );
    expect(screen.getByText('ページ一覧コンテンツ')).toBeInTheDocument();
  });

  it('非アクティブタブのコンテンツは表示されない', () => {
    render(
      <ViewerListModal
        open={true}
        onOpenChange={vi.fn()}
        tabs={tabs}
        activeTab='pages'
        onTabChange={vi.fn()}
      />
    );
    expect(screen.queryByText('ブックマークコンテンツ')).not.toBeInTheDocument();
  });

  it('タブクリックで onTabChange が呼ばれる', () => {
    const onTabChange = vi.fn();
    render(
      <ViewerListModal
        open={true}
        onOpenChange={vi.fn()}
        tabs={tabs}
        activeTab='pages'
        onTabChange={onTabChange}
      />
    );
    fireEvent.click(screen.getByRole('tab', { name: /ブックマーク/ }));
    expect(onTabChange).toHaveBeenCalledWith('bookmarks');
  });

  it('X ボタンクリックで onOpenChange(false) が呼ばれる', () => {
    const onOpenChange = vi.fn();
    render(
      <ViewerListModal
        open={true}
        onOpenChange={onOpenChange}
        tabs={tabs}
        activeTab='pages'
        onTabChange={vi.fn()}
      />
    );
    fireEvent.click(screen.getByTitle('閉じる'));
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });
});

// jsdom はコンテナクエリの実レイアウトを計算できないため、狭い幅の切替はクラス名で固定する
// （ImportDialogBody.test.tsx と同じ例外扱い）
describe('狭い幅のタブ帯', () => {
  it('モーダル幅が 48rem 未満では折り返さず横スクロールにし、右端をフェードで示す', () => {
    render(
      <ViewerListModal
        open={true}
        onOpenChange={vi.fn()}
        tabs={tabs}
        activeTab='pages'
        onTabChange={vi.fn()}
      />
    );
    const tablist = screen.getByRole('tablist');
    // no-scrollbar は index.css の素のクラスで変種を付けられないため無条件（PC は折り返して溢れない）
    expect(tablist).toHaveClass(
      'flex-wrap',
      '@max-3xl:flex-nowrap',
      '@max-3xl:overflow-x-auto',
      'no-scrollbar'
    );
    // 「右にまだある」の手掛かり（design_system §7.7.1 の例外条件）
    expect(tablist.className).toContain('@max-3xl:[mask-image:');
    // 判定はビューポートでなくモーダル自身の幅（カードが @container）
    expect(screen.getByTestId('unified-modal-content')).toHaveClass('@container');
  });

  it('末尾のスペーサーで最後のチップがフェードに隠れない', () => {
    render(
      <ViewerListModal
        open={true}
        onOpenChange={vi.fn()}
        tabs={tabs}
        activeTab='pages'
        onTabChange={vi.fn()}
      />
    );
    const tablist = screen.getByRole('tablist');
    const spacer = tablist.lastElementChild as HTMLElement;
    expect(spacer.getAttribute('role')).not.toBe('tab');
    expect(spacer).toHaveAttribute('aria-hidden', 'true');
    expect(spacer).toHaveClass('shrink-0', 'hidden', '@max-3xl:block');
  });
});

describe('activeTab が tabs に無いとき', () => {
  // 目次タブを開いたまま章の無い作品へ切り替わると listTab='toc' だけが残り得る
  it('先頭タブのコンテンツへフォールバックする', () => {
    render(
      <ViewerListModal
        open={true}
        onOpenChange={vi.fn()}
        tabs={tabs}
        activeTab='toc'
        onTabChange={vi.fn()}
      />
    );
    expect(screen.getByText('ページ一覧コンテンツ')).toBeInTheDocument();
  });

  describe('横スワイプ', () => {
    const swipeLeft = (outer: HTMLElement) => {
      const fire = (type: string, x: number) =>
        act(() => {
          outer.dispatchEvent(
            new PointerEvent(type, {
              bubbles: true,
              pointerId: 1,
              pointerType: 'touch',
              clientX: x,
              clientY: 300
            })
          );
        });
      fire('pointerdown', 300);
      fire('pointermove', 250);
      act(() => {
        vi.advanceTimersByTime(300);
      });
      fire('pointermove', 150);
      return () => {
        fire('pointerup', 150);
        act(() => {
          vi.advanceTimersByTime(300);
        });
      };
    };
    const renderModal = (onTabChange = vi.fn()) => {
      render(
        <ViewerListModal
          open={true}
          onOpenChange={vi.fn()}
          tabs={tabs}
          activeTab='pages'
          onTabChange={onTabChange}
        />
      );
      const outer = document.querySelector('.touch-pan-y') as HTMLElement;
      outer.getBoundingClientRect = () => ({ width: 400 }) as DOMRect;
      return { outer, onTabChange };
    };

    it('左スワイプで次のタブの key を onTabChange へ渡す', () => {
      vi.useFakeTimers();
      vi.setSystemTime(0);
      try {
        const { outer, onTabChange } = renderModal();
        swipeLeft(outer)();
        expect(onTabChange).toHaveBeenCalledWith('bookmarks');
      } finally {
        vi.useRealTimers();
      }
    });

    it('ドラッグ中の隣のタブは本物でなくスケルトンで描く', () => {
      vi.useFakeTimers();
      vi.setSystemTime(0);
      try {
        const { outer } = renderModal();
        expect(screen.queryByTestId('viewer-list-tab-skeleton')).toBeNull();
        const release = swipeLeft(outer);
        expect(screen.getByTestId('viewer-list-tab-skeleton')).toBeInTheDocument();
        expect(screen.queryByText('ブックマークコンテンツ')).not.toBeInTheDocument();
        release();
      } finally {
        vi.useRealTimers();
      }
    });

    it('TabDef.preview があればスケルトンの代わりにそれを描く', () => {
      vi.useFakeTimers();
      vi.setSystemTime(0);
      try {
        const withPreview = [tabs[0], { ...tabs[1], preview: <div>PV</div> }];
        render(
          <ViewerListModal
            open={true}
            onOpenChange={vi.fn()}
            tabs={withPreview}
            activeTab='pages'
            onTabChange={vi.fn()}
          />
        );
        const outer = document.querySelector('.touch-pan-y') as HTMLElement;
        outer.getBoundingClientRect = () => ({ width: 400 }) as DOMRect;
        swipeLeft(outer);
        expect(screen.getByText('PV')).toBeInTheDocument();
      } finally {
        vi.useRealTimers();
      }
    });
  });
});
