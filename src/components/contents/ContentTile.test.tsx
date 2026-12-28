import { render, screen, within, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import React from 'react';
import type { ProcessingInfo } from '../../hooks/useProcessingStatus';
import { createMockPurchaseContent } from '../../test-utils/mockContent';

const mockUseProcessingStatus = vi.fn<() => ProcessingInfo | null>(() => null);
vi.mock('../../hooks/useProcessingStatus', () => ({
  useProcessingStatus: () => mockUseProcessingStatus()
}));

const mockNavigate = vi.fn();
const mockLocation = { pathname: '/contents', search: '' };
vi.mock('react-router-dom', () => ({
  useNavigate: () => mockNavigate,
  useLocation: () => mockLocation
}));

let capturedOnOpenChange: ((open: boolean) => void) | undefined = undefined;
vi.mock('../ui/context-menu', () => ({
  ContextMenu: ({
    children,
    onOpenChange
  }: {
    children: React.ReactNode;
    onOpenChange?: (open: boolean) => void;
  }) => {
    capturedOnOpenChange = onOpenChange;
    return React.createElement(React.Fragment, null, children);
  },
  ContextMenuTrigger: ({ children }: { children: React.ReactNode }) =>
    React.createElement(React.Fragment, null, children)
}));

let menuRendered = false;
vi.mock('./ContentCardMenu', () => ({
  ContentCardMenuContent: () => {
    menuRendered = true;
    return null;
  }
}));

import ContentTile from './ContentTile';
import { resetNewBadgeSettingForTest } from '../../utils/newBadgeSettingStore';
import { seedNewBadgeSetting } from '../../test-utils/seedNewBadgeSetting';

const mockProduct = createMockPurchaseContent({
  title: 'テストコンテンツ',
  maturity: 'all',
  type: 'manga'
});

const defaultSelection = {
  isSelected: false,
  selectionModeRef: { current: false } as React.RefObject<boolean>,
  index: 0,
  onSelect: vi.fn(),
  onAddToSelection: vi.fn()
};

beforeEach(() => {
  vi.clearAllMocks();
  mockUseProcessingStatus.mockReturnValue(null);
  menuRendered = false;
  capturedOnOpenChange = undefined;
  resetNewBadgeSettingForTest();
});

describe('ContentTile: 新着バッジ', () => {
  it('新着の作品ではサムネ左下に「新着」が出る', async () => {
    await seedNewBadgeSetting();
    render(
      <ContentTile
        product={{ ...mockProduct, createdAt: new Date().toISOString() }}
        showTitle
        showBadge
        selection={defaultSelection}
      />
    );
    expect(screen.getByText('新着')).toHaveClass('absolute', 'bottom-1.5', 'left-1.5');
  });
});

describe('ContentTile: サムネ表示', () => {
  it('1:1（aspect-square）で角丸は CSS 変数駆動の ta-tile-radius', () => {
    render(
      <ContentTile
        product={{ ...mockProduct, thumbnailUrl: 'https://example.com/thumb.jpg' }}
        showTitle={true}
        showBadge={true}
        selection={defaultSelection}
      />
    );
    const thumb = screen.getByTestId('row-thumbnail');
    expect(thumb.className).toContain('aspect-square');
    expect(thumb.className).toContain('ta-tile-radius');
    expect(thumb.className).not.toContain('rounded-xl');
  });

  it('object-fit は表示設定の CSS 変数に従う（cover/contain をハードコードしない）', () => {
    render(
      <ContentTile
        product={{ ...mockProduct, thumbnailUrl: 'https://example.com/thumb.jpg' }}
        showTitle={true}
        showBadge={true}
        selection={defaultSelection}
      />
    );
    const img = screen.getByTestId('row-thumbnail').querySelector('img');
    expect(img?.className).toContain('ta-thumb-fit');
    expect(img?.className).not.toContain('object-cover');
    expect(img?.className).not.toContain('object-contain');
  });
});

describe('ContentTile: タイトル表示', () => {
  it('showTitle=true でサムネ外側にタイトルが表示される（プレースホルダー内には出さない＝重複しない）', () => {
    render(
      <ContentTile
        product={mockProduct}
        showTitle={true}
        showBadge={false}
        selection={defaultSelection}
      />
    );
    expect(screen.getByText('テストコンテンツ')).toBeInTheDocument();
    expect(
      within(screen.getByTestId('content-type-placeholder')).queryByText('テストコンテンツ')
    ).not.toBeInTheDocument();
  });

  it('showTitle=false かつサムネイル画像ありでは、タイトルが表示されない', () => {
    render(
      <ContentTile
        product={{ ...mockProduct, thumbnailUrl: 'https://example.com/thumb.jpg' }}
        showTitle={false}
        showBadge={false}
        selection={defaultSelection}
      />
    );
    expect(screen.queryByText('テストコンテンツ')).not.toBeInTheDocument();
  });

  // サムネ無しタイル（種別アイコンのみ）がタイトル非表示だと見分けがつかなくなるため、
  // プレースホルダーのアイコン下（caption）にだけタイトルを出す
  it('showTitle=false かつサムネイル無し（プレースホルダー）では、アイコン下にタイトルが表示される', () => {
    render(
      <ContentTile
        product={mockProduct}
        showTitle={false}
        showBadge={false}
        selection={defaultSelection}
      />
    );
    expect(
      within(screen.getByTestId('content-type-placeholder')).getByText('テストコンテンツ')
    ).toBeInTheDocument();
    // サムネ外側の <p> 側には出さない（プレースホルダー内の1箇所のみ）
    expect(screen.getAllByText('テストコンテンツ')).toHaveLength(1);
  });
});

describe('ContentTile: バッジ表示', () => {
  it('showBadge=true でサムネ内側左上にバッジが表示される', () => {
    render(
      <ContentTile
        product={{ ...mockProduct, maturity: 'r18' }}
        maturityName='R18'
        showTitle={false}
        showBadge={true}
        selection={defaultSelection}
      />
    );
    expect(screen.getByText('manga')).toBeInTheDocument();
    expect(screen.getByText('R18')).toBeInTheDocument();
  });

  it('showBadge=false でバッジが表示されない', () => {
    render(
      <ContentTile
        product={{ ...mockProduct, maturity: 'r18' }}
        maturityName='R18'
        showTitle={false}
        showBadge={false}
        selection={defaultSelection}
      />
    );
    expect(screen.queryByText('manga')).not.toBeInTheDocument();
    expect(screen.queryByText('R18')).not.toBeInTheDocument();
  });
});

describe('ContentTile: クリック遷移（リスト表示と同等）', () => {
  it('通常クリックで /contents/:id へ遷移する', () => {
    render(
      <ContentTile
        product={mockProduct}
        showTitle={true}
        showBadge={true}
        selection={defaultSelection}
      />
    );
    fireEvent.click(screen.getByRole('article'));
    expect(mockNavigate).toHaveBeenCalledWith(`/contents/${mockProduct.id}`);
  });

  it('選択モード中はクリックが選択トグルになり navigate しない', () => {
    const onSelect = vi.fn().mockReturnValue(true);
    render(
      <ContentTile
        product={mockProduct}
        showTitle={true}
        showBadge={true}
        selection={{
          ...defaultSelection,
          selectionModeRef: { current: true } as React.RefObject<boolean>,
          onSelect
        }}
      />
    );
    fireEvent.click(screen.getByRole('article'));
    expect(onSelect).toHaveBeenCalled();
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it('isSelected=true でリングクラスとチェックバッジが付く', () => {
    render(
      <ContentTile
        product={mockProduct}
        showTitle={true}
        showBadge={true}
        selection={{ ...defaultSelection, isSelected: true }}
      />
    );
    // 選択枠は article の className ではなくオーバーレイ要素で描く。box-shadow inset /
    // outline は「背景の上・子要素の下」に描かれるため、サムネが article を全面カバーする
    // タイル表示では見えない（docs/lessons.md）。子より後ろに重ねる contract を固定する
    expect(screen.getByTestId('selection-frame')).toBeInTheDocument();
    expect(screen.getByLabelText('選択済み')).toBeInTheDocument();
  });
});

describe('ContentTile: 右クリックメニュー', () => {
  it('コンテキストメニューが描画される', () => {
    render(
      <ContentTile
        product={mockProduct}
        showTitle={true}
        showBadge={true}
        selection={defaultSelection}
      />
    );
    expect(menuRendered).toBe(true);
  });

  it('メニューが開いた直後の click は navigate を抑止する（長押しガード）', () => {
    render(
      <ContentTile
        product={mockProduct}
        showTitle={true}
        showBadge={true}
        selection={defaultSelection}
      />
    );
    capturedOnOpenChange?.(true);
    fireEvent.click(screen.getByRole('article'));
    expect(mockNavigate).not.toHaveBeenCalled();
  });
});

// カードにはあるがタイル表示では持たない機能の回帰ガード（リスト表示と同等の方針）
describe('ContentTile: サムネの機能パリティ（回帰ガード）', () => {
  it('進捗バーを描画しない', () => {
    render(
      <ContentTile
        product={{ ...mockProduct, progressPercent: 40 }}
        showTitle={true}
        showBadge={true}
        selection={defaultSelection}
      />
    );
    expect(screen.queryByRole('progressbar')).not.toBeInTheDocument();
  });

  it('バリアントカルーセルの矢印を描画しない', () => {
    render(
      <ContentTile
        product={mockProduct}
        showTitle={true}
        showBadge={true}
        selection={defaultSelection}
      />
    );
    expect(screen.queryByLabelText('前のバリアント')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('次のバリアント')).not.toBeInTheDocument();
  });

  it('トラックリストを描画しない（複数ファイルでも）', () => {
    render(
      <ContentTile
        product={{
          ...mockProduct,
          type: 'video',
          fileCount: 2,
          files: [
            { fileIndex: 0, fileName: 'a.mp4', length: 1000 },
            { fileIndex: 1, fileName: 'b.mp4', length: 2000 }
          ]
        }}
        showTitle={true}
        showBadge={true}
        selection={defaultSelection}
      />
    );
    expect(screen.queryByText('a.mp4')).not.toBeInTheDocument();
  });
});
