import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { ViewerFloatingBottomPanel } from './ViewerFloatingBottomPanel';

// MiniPlayer は Router / 再生 Context に依存する（非アクティブ時 null）ためスタブ化する。
// props（variant/compact の中継）を検証できるよう、受け取った値を data-* へ出す
vi.mock('../MiniPlayer', () => ({
  MiniPlayer: (p: { variant: string; compact?: boolean }) => (
    <div
      data-testid='mini-player-stub'
      data-variant={p.variant}
      data-compact={String(p.compact ?? false)}
    />
  )
}));
import type { ViewerZoomMode } from '../../types/viewer';
import type { BookmarkMarkState } from './bookmarkMark';

const defaultProps = {
  pageNumber: 3,
  totalPages: 10,
  sliderDir: 'ltr' as const,
  visible: true,
  onGoto: vi.fn(),
  onOpenPageInfo: vi.fn(),
  onOpenPageAttributes: vi.fn(),
  bookmarkMark: { kind: 'none' } as BookmarkMarkState,
  zoomMode: 'fit' as ViewerZoomMode,
  effectiveScalePercent: 100,
  canZoomIn: true,
  canZoomOut: false,
  onZoomIn: vi.fn(),
  onZoomOut: vi.fn(),
  onSetZoomMode: vi.fn(),
  isFullscreen: false,
  onToggleFullscreen: vi.fn()
};

describe('ViewerFloatingBottomPanel', () => {
  it('現在ページ番号を表示する', () => {
    render(<ViewerFloatingBottomPanel {...defaultProps} pageNumber={3} totalPages={10} />);
    expect(screen.getByText('3')).toBeInTheDocument();
  });

  it('総ページ数を表示する', () => {
    render(<ViewerFloatingBottomPanel {...defaultProps} pageNumber={3} totalPages={10} />);
    expect(screen.getByText('/ 10')).toBeInTheDocument();
  });

  it('totalPages>0 の場合は Slider を表示する', () => {
    render(<ViewerFloatingBottomPanel {...defaultProps} totalPages={5} />);
    expect(screen.getByRole('slider')).toBeInTheDocument();
  });

  it('totalPages=0 の場合は Slider を表示しない', () => {
    render(<ViewerFloatingBottomPanel {...defaultProps} totalPages={0} />);
    expect(screen.queryByRole('slider')).not.toBeInTheDocument();
  });

  it('visible=true のとき pointer-events-auto クラスが付く', () => {
    const { container } = render(<ViewerFloatingBottomPanel {...defaultProps} visible />);
    expect(container.firstChild).toHaveClass('pointer-events-auto');
  });

  it('visible=false のとき pointer-events-none クラスが付く', () => {
    const { container } = render(<ViewerFloatingBottomPanel {...defaultProps} visible={false} />);
    expect(container.firstChild).toHaveClass('pointer-events-none');
  });

  it('ページ一覧/ブックマーク一覧ボタンは存在しない（チップに統合済み）', () => {
    render(<ViewerFloatingBottomPanel {...defaultProps} />);
    expect(screen.queryByTitle('ページ一覧')).not.toBeInTheDocument();
    expect(screen.queryByTitle('ブックマーク一覧')).not.toBeInTheDocument();
  });

  it('isFullscreen=false のときフルスクリーンボタンが表示される', () => {
    render(<ViewerFloatingBottomPanel {...defaultProps} isFullscreen={false} />);
    expect(screen.getByTitle('全画面')).toBeInTheDocument();
  });

  it('isFullscreen=true のとき全画面解除ボタンが表示される', () => {
    render(<ViewerFloatingBottomPanel {...defaultProps} isFullscreen={true} />);
    expect(screen.getByTitle('全画面解除')).toBeInTheDocument();
  });

  it('フルスクリーンボタンクリックで onToggleFullscreen が呼ばれる', () => {
    const onToggleFullscreen = vi.fn();
    render(<ViewerFloatingBottomPanel {...defaultProps} onToggleFullscreen={onToggleFullscreen} />);
    fireEvent.click(screen.getByTitle('全画面'));
    expect(onToggleFullscreen).toHaveBeenCalled();
  });

  it('bookmarkMark=none のとき title が「ブックマークを追加（評価・タグ）」になる', () => {
    render(<ViewerFloatingBottomPanel {...defaultProps} bookmarkMark={{ kind: 'none' }} />);
    expect(screen.getByTitle('ブックマークを追加（評価・タグ）')).toBeInTheDocument();
  });

  it('bookmarkMark=full のとき title が「ブックマークを編集（評価・タグ）」になる', () => {
    render(<ViewerFloatingBottomPanel {...defaultProps} bookmarkMark={{ kind: 'full' }} />);
    expect(screen.getByTitle('ブックマークを編集（評価・タグ）')).toBeInTheDocument();
  });

  it('ブックマークを追加ボタンクリックで onOpenPageInfo が呼ばれる', () => {
    const onOpenPageInfo = vi.fn();
    render(<ViewerFloatingBottomPanel {...defaultProps} onOpenPageInfo={onOpenPageInfo} />);
    fireEvent.click(screen.getByTitle('ブックマークを追加（評価・タグ）'));
    expect(onOpenPageInfo).toHaveBeenCalled();
  });

  it('「ページ属性を編集」ボタンが表示される', () => {
    render(<ViewerFloatingBottomPanel {...defaultProps} />);
    expect(screen.getByTitle('ページ属性を編集')).toBeInTheDocument();
  });

  it('「ページ属性を編集」ボタンクリックで onOpenPageAttributes が呼ばれる', () => {
    const onOpenPageAttributes = vi.fn();
    render(
      <ViewerFloatingBottomPanel {...defaultProps} onOpenPageAttributes={onOpenPageAttributes} />
    );
    fireEvent.click(screen.getByTitle('ページ属性を編集'));
    expect(onOpenPageAttributes).toHaveBeenCalled();
  });

  it('fileChip を渡すとギャラリーチップが表示される', () => {
    render(<ViewerFloatingBottomPanel {...defaultProps} fileChip={{ onOpen: vi.fn() }} />);
    expect(screen.getByTitle('ギャラリーを開く')).toBeInTheDocument();
    expect(screen.getByText('ギャラリー')).toBeInTheDocument();
  });

  it('fileChip クリックで onOpen が呼ばれる', () => {
    const onOpen = vi.fn();
    render(<ViewerFloatingBottomPanel {...defaultProps} fileChip={{ onOpen }} />);
    fireEvent.click(screen.getByTitle('ギャラリーを開く'));
    expect(onOpen).toHaveBeenCalled();
  });

  it('fileChip を渡さないとチップは表示されない', () => {
    render(<ViewerFloatingBottomPanel {...defaultProps} />);
    expect(screen.queryByTitle('ギャラリーを開く')).not.toBeInTheDocument();
  });

  describe('extras（追加のチップと帯）の中継', () => {
    it('extras を渡さないとチップも帯も表示されない', () => {
      render(<ViewerFloatingBottomPanel {...defaultProps} />);
      expect(screen.queryByTestId('diff-chip')).not.toBeInTheDocument();
      expect(screen.queryByTestId('diff-strip')).not.toBeInTheDocument();
    });

    it('extras.chips を渡すとページ番号とギャラリーチップの間に表示される', () => {
      render(
        <ViewerFloatingBottomPanel
          {...defaultProps}
          extras={{ chips: <span data-testid='diff-chip'>差分 1 / 3</span>, above: null }}
        />
      );
      expect(screen.getByTestId('diff-chip')).toBeInTheDocument();
    });

    it('extras.above を渡すと above スロットへ入り、カードの外側に描画される', () => {
      const { container } = render(
        <ViewerFloatingBottomPanel
          {...defaultProps}
          extras={{ chips: null, above: <div data-testid='diff-strip'>帯</div> }}
        />
      );
      expect(screen.getByTestId('diff-strip')).toBeInTheDocument();
      // above はカード（FLOATING_SURFACE の面）の外に居る = 直接の親がカードではない
      const strip = screen.getByTestId('diff-strip');
      const card = container.querySelector('.bg-neutral-100\\/85');
      expect(card?.contains(strip)).toBe(false);
    });

    it('extras.above が null なら帯は表示されない（チップだけ出せる）', () => {
      render(
        <ViewerFloatingBottomPanel
          {...defaultProps}
          extras={{ chips: <span data-testid='diff-chip'>差分</span>, above: null }}
        />
      );
      expect(screen.getByTestId('diff-chip')).toBeInTheDocument();
      expect(screen.queryByTestId('diff-strip')).not.toBeInTheDocument();
    });
  });

  it('bookmarkMark=full のとき塗りつぶしアイコンが描画される', () => {
    render(<ViewerFloatingBottomPanel {...defaultProps} bookmarkMark={{ kind: 'full' }} />);
    expect(screen.getByTestId('bookmark-icon-filled')).toBeInTheDocument();
  });

  it('bookmarkMark=partial topLeft のとき左上ドットが描画される', () => {
    const mark: BookmarkMarkState = { kind: 'partial', topLeft: true, topRight: false };
    render(<ViewerFloatingBottomPanel {...defaultProps} bookmarkMark={mark} />);
    expect(screen.getByTestId('bookmark-dot-top-left')).toBeInTheDocument();
    expect(screen.queryByTestId('bookmark-dot-top-right')).not.toBeInTheDocument();
  });

  it('内部パネルがライト基底面＋ダークバリアントを持つ', () => {
    const { container } = render(<ViewerFloatingBottomPanel {...defaultProps} />);
    const inner = container.querySelector('.bg-neutral-100\\/85');
    expect(inner).toBeInTheDocument();
    expect(inner).toHaveClass('dark:bg-neutral-800/75');
  });

  describe('compact prop の中継', () => {
    it('compact 未指定のとき外枠に通常の bottom クラスが付く', () => {
      const { container } = render(<ViewerFloatingBottomPanel {...defaultProps} />);
      expect(container.firstChild).toHaveClass('bottom-[calc(2rem+var(--viewer-safe-bottom))]');
    });

    it('compact=true のとき外枠 style.bottom が設定される', () => {
      const { container } = render(<ViewerFloatingBottomPanel {...defaultProps} compact />);
      const el = container.firstChild as HTMLElement;
      expect(el.style.bottom).toBeTruthy();
    });

    it('compact=true のとき外枠 style.width が設定される', () => {
      const { container } = render(<ViewerFloatingBottomPanel {...defaultProps} compact />);
      const el = container.firstChild as HTMLElement;
      expect(el.style.width).toBeTruthy();
    });

    it('compact=true のとき通常の bottom クラスが付かない', () => {
      const { container } = render(<ViewerFloatingBottomPanel {...defaultProps} compact />);
      expect(container.firstChild).not.toHaveClass(
        'bottom-[calc(2rem+env(safe-area-inset-bottom))]'
      );
    });
  });

  it('sliderValue を渡すと Slider の aria-valuenow がその値になる', () => {
    render(<ViewerFloatingBottomPanel {...defaultProps} pageNumber={2} sliderValue={2.5} />);
    const slider = screen.getByRole('slider');
    expect(slider).toHaveAttribute('aria-valuenow', '2.5');
  });

  it("spreadSelect（target='bookmark'）を渡すと左右の項目が出る", () => {
    render(
      <ViewerFloatingBottomPanel
        {...defaultProps}
        spreadSelect={{
          target: 'bookmark',
          displayPages: [4, 5],
          bookmarkedPages: new Set(),
          onSelect: vi.fn(),
          onCancel: vi.fn()
        }}
      />
    );
    expect(screen.getByRole('button', { name: '左のページ 4' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '右のページ 5' })).toBeInTheDocument();
  });

  it('displayPages=[2,3] のとき「2 - 3」と「/ 10」を表示する（見開き）', () => {
    render(
      <ViewerFloatingBottomPanel
        {...defaultProps}
        pageNumber={2}
        totalPages={10}
        displayPages={[2, 3]}
      />
    );
    expect(screen.getByText('2 - 3')).toBeInTheDocument();
    expect(screen.getByText('/ 10')).toBeInTheDocument();
  });

  describe('compact レイアウト（ボタンをシークバー上に移動）', () => {
    it('compact=true のとき全画面ボタンがシークバーより前に来る', () => {
      render(<ViewerFloatingBottomPanel {...defaultProps} compact />);
      const fullscreenBtn = screen.getByTitle('全画面');
      const slider = screen.getByRole('slider');
      // DOCUMENT_POSITION_FOLLOWING (4): slider は fullscreenBtn より後にある
      expect(
        fullscreenBtn.compareDocumentPosition(slider) & Node.DOCUMENT_POSITION_FOLLOWING
      ).toBeTruthy();
    });

    it('通常レイアウトではシークバーが全画面ボタンより前に来る', () => {
      render(<ViewerFloatingBottomPanel {...defaultProps} />);
      const fullscreenBtn = screen.getByTitle('全画面');
      const slider = screen.getByRole('slider');
      // DOCUMENT_POSITION_PRECEDING (2): slider は fullscreenBtn より前にある
      expect(
        fullscreenBtn.compareDocumentPosition(slider) & Node.DOCUMENT_POSITION_PRECEDING
      ).toBeTruthy();
    });

    it('compact=true のとき区切り線（border-t 要素）を持たない', () => {
      const { container } = render(<ViewerFloatingBottomPanel {...defaultProps} compact />);
      // 通常レイアウトの下段は border-t を持つが compact では廃止
      const inner = container.querySelector('.bg-neutral-100\\/85') as HTMLElement;
      expect(inner.querySelector('.border-t')).not.toBeInTheDocument();
    });

    it('通常レイアウトでは区切り線（border-t 要素）が存在する', () => {
      const { container } = render(<ViewerFloatingBottomPanel {...defaultProps} />);
      const inner = container.querySelector('.bg-neutral-100\\/85') as HTMLElement;
      expect(inner.querySelector('.border-t')).toBeInTheDocument();
    });
  });

  describe('MiniPlayer への variant/compact の中継', () => {
    it('通常レイアウトでは variant=floating・compact=false を渡す', () => {
      render(<ViewerFloatingBottomPanel {...defaultProps} />);
      const stub = screen.getByTestId('mini-player-stub');
      expect(stub).toHaveAttribute('data-variant', 'floating');
      expect(stub).toHaveAttribute('data-compact', 'false');
    });

    it('compact=true のとき MiniPlayer にも compact=true を渡す', () => {
      render(<ViewerFloatingBottomPanel {...defaultProps} compact />);
      const stub = screen.getByTestId('mini-player-stub');
      expect(stub).toHaveAttribute('data-variant', 'floating');
      expect(stub).toHaveAttribute('data-compact', 'true');
    });
  });
});
