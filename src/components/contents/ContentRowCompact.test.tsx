import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import React from 'react';
import type { ProcessingInfo } from '../../hooks/useProcessingStatus';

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

import ContentRowCompact from './ContentRowCompact';
import { resetNewBadgeSettingForTest } from '../../utils/newBadgeSettingStore';
import { seedNewBadgeSetting } from '../../test-utils/seedNewBadgeSetting';
import type { Content } from '../../types/ui';

const mockProduct: Content = {
  id: 1,
  title: 'テストコンテンツ',
  platformName: 'テストプラットフォーム',
  creatorList: [],
  tags: [],
  price: 1000,
  currency: 'JPY',
  rating: 4.5,
  progressPercent: null,
  isCompleted: false,
  hasOwnProgress: false,
  lastReadPosition: null,
  lastReadFileIndex: null,
  currentFileLength: null,
  fileCount: 1,
  positionPercent: null,
  maturity: 'all',
  type: 'manga',
  createdAt: '2024-03-12T00:00:00.000Z',
  updatedAt: '2024-03-12T00:00:00.000Z',
  platformType: 'purchase',
  publisherName: 'テスト出版社',
  purchaseDate: null
};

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

describe('ContentRowCompact: 情報の描画', () => {
  it('タイトルと作者だけを表示する（価格・評価・追加日は出さない）', () => {
    render(<ContentRowCompact product={mockProduct} selection={defaultSelection} />);
    expect(screen.getByText('テストコンテンツ')).toBeInTheDocument();
    expect(screen.getByText('テスト出版社')).toBeInTheDocument();
    expect(screen.queryByTestId('price')).not.toBeInTheDocument();
    expect(screen.queryByTestId('added-at')).not.toBeInTheDocument();
  });
});

describe('ContentRowCompact: 新着バッジ', () => {
  it('新着の作品ではタイトルの後ろに「新着」が出る', async () => {
    await seedNewBadgeSetting();
    render(
      <ContentRowCompact
        product={{ ...mockProduct, createdAt: new Date().toISOString() }}
        selection={defaultSelection}
      />
    );
    const title = screen.getByText('テストコンテンツ');
    const chip = screen.getByText('新着');
    expect(title.compareDocumentPosition(chip) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(chip.parentElement).toBe(title.parentElement);
  });
});

describe('ContentRowCompact: クリック遷移', () => {
  it('通常クリックで /contents/:id へ遷移する', () => {
    render(<ContentRowCompact product={mockProduct} selection={defaultSelection} />);
    fireEvent.click(screen.getByRole('article'));
    expect(mockNavigate).toHaveBeenCalledWith('/contents/1');
  });

  it('選択モード中はクリックが選択トグルになり navigate しない', () => {
    const onSelect = vi.fn().mockReturnValue(true);
    render(
      <ContentRowCompact
        product={mockProduct}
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
      <ContentRowCompact
        product={mockProduct}
        selection={{ ...defaultSelection, isSelected: true }}
      />
    );
    // 選択枠はオーバーレイ要素で描く（compact は gap が常に 0 で、article 自身の外側リングだと
    // 下辺が次の行に上書きされる。ContentRowShell の SELECTION_FRAME_CLASS 参照）
    expect(screen.getByTestId('selection-frame')).toBeInTheDocument();
    expect(screen.getByLabelText('選択済み')).toBeInTheDocument();
  });
});

describe('ContentRowCompact: 右端のバッジ列', () => {
  it('右端の列（w-8 / self-center）として置く', () => {
    render(<ContentRowCompact product={mockProduct} selection={defaultSelection} />);
    const col = screen.getByTestId('row-badge-column');
    expect(col.className).not.toContain('absolute');
    expect(col.className).toContain('w-8');
    expect(col.className).toContain('self-center');
  });
});

describe('ContentRowCompact: 狭い幅（コンテナ 560px 未満）で 2 行にする', () => {
  it('本文の容れ物が縦積み（flex-col / items-start / gap-0）になる', () => {
    render(<ContentRowCompact product={mockProduct} selection={defaultSelection} />);
    const body = screen.getByTestId('row-compact-body');
    expect(body.className).toContain('@max-[560px]:flex-col');
    expect(body.className).toContain('@max-[560px]:items-start');
    expect(body.className).toContain('@max-[560px]:gap-0');
  });

  it('タイトルと作者は狭い幅で全幅 truncate（2 行目で切れる）', () => {
    render(<ContentRowCompact product={mockProduct} selection={defaultSelection} />);
    // 幅クラスはタイトル + 新着チップを包む外側の div が持つ（p は中で truncate）
    const title = screen.getByText('テストコンテンツ');
    expect(title.className).toContain('truncate');
    expect(title.parentElement?.className).toContain('@max-[560px]:w-full');
    const author = screen.getByTestId('row-compact-author');
    expect(author.className).toContain('shrink-0');
    expect(author.className).toContain('@max-[560px]:w-full');
    expect(author.className).toContain('@max-[560px]:truncate');
  });

  // article 自身が @container なので、article に付けた @max-[...] は自分の幅では効かない
  // （コンテナクエリは祖先のコンテナを見る）。狭い幅の切り替えは子孫にだけ付ける
  it('article 自身には @max-[560px]: のクラスを付けず、バッジ列は self-center のまま', () => {
    render(<ContentRowCompact product={mockProduct} selection={defaultSelection} />);
    expect(screen.getByRole('article').className).not.toMatch(/@max-\[560px\]:/);
    expect(screen.getByTestId('row-badge-column').className).toContain('self-center');
  });
});

describe('ContentRowCompact: 右クリックメニュー', () => {
  it('コンテキストメニューが描画される', () => {
    render(<ContentRowCompact product={mockProduct} selection={defaultSelection} />);
    expect(menuRendered).toBe(true);
  });

  it('メニューが開いた直後の click は navigate を抑止する（長押しガード）', () => {
    render(<ContentRowCompact product={mockProduct} selection={defaultSelection} />);
    capturedOnOpenChange?.(true);
    fireEvent.click(screen.getByRole('article'));
    expect(mockNavigate).not.toHaveBeenCalled();
  });
});

describe('ContentRowCompact: 進捗バー', () => {
  it('progressPercent があっても進捗バーを表示しない', () => {
    render(
      <ContentRowCompact
        product={{ ...mockProduct, progressPercent: 40 }}
        selection={defaultSelection}
      />
    );
    expect(screen.queryByRole('progressbar')).not.toBeInTheDocument();
  });
});

describe('ContentRowCompact: サムネ表示', () => {
  it('正方形領域（size-8）を保ち、object-fit は表示設定の CSS 変数に従う', () => {
    render(
      <ContentRowCompact
        product={{ ...mockProduct, thumbnailUrl: 'https://example.com/thumb.jpg' }}
        selection={defaultSelection}
      />
    );
    const thumb = screen.getByTestId('row-thumbnail');
    expect(thumb.className).toContain('size-8');
    const img = thumb.querySelector('img');
    expect(img?.className).toContain('ta-thumb-fit');
    expect(img?.className).not.toContain('object-cover');
    expect(img?.className).not.toContain('object-contain');
  });

  it('角丸は通常リストより小さい rounded-sm(4px) を保つ（面の 12px へ引き上げられない回帰ガード）', () => {
    render(
      <ContentRowCompact
        product={{ ...mockProduct, thumbnailUrl: 'https://example.com/thumb.jpg' }}
        selection={defaultSelection}
      />
    );
    const thumb = screen.getByTestId('row-thumbnail');
    expect(thumb.className).toContain('rounded-sm');
    expect(thumb.className).not.toContain('rounded-xl');
  });

  it('img は種別に応じたグラデーションを下地に持つ（contain 時の余白がプレースホルダーと一致する）', () => {
    render(
      <ContentRowCompact
        product={{
          ...mockProduct,
          type: 'video',
          thumbnailUrl: 'https://example.com/thumb.jpg'
        }}
        selection={defaultSelection}
      />
    );
    const img = screen.getByTestId('row-thumbnail').querySelector('img');
    expect(img?.className).toContain('bg-gradient-to-br');
    expect(img?.className).toContain('from-blue-500/15');
  });
});

// カードにはあるがコンパクト行では持たない機能の回帰ガード
describe('ContentRowCompact: サムネの機能パリティ（回帰ガード）', () => {
  it('シークゾーンを描画しない（onSeek を渡していない）', () => {
    render(
      <ContentRowCompact
        product={{ ...mockProduct, progressPercent: 40 }}
        selection={defaultSelection}
      />
    );
    expect(screen.queryByTestId('seek-zone')).not.toBeInTheDocument();
  });

  it('バリアントカルーセルの矢印を描画しない', () => {
    render(<ContentRowCompact product={mockProduct} selection={defaultSelection} />);
    expect(screen.queryByLabelText('前のバリアント')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('次のバリアント')).not.toBeInTheDocument();
  });

  it('トラックリストを描画しない（複数ファイルでも）', () => {
    render(
      <ContentRowCompact
        product={{
          ...mockProduct,
          type: 'video',
          fileCount: 2,
          files: [
            { fileIndex: 0, fileName: 'a.mp4', length: 1000 },
            { fileIndex: 1, fileName: 'b.mp4', length: 2000 }
          ]
        }}
        selection={defaultSelection}
      />
    );
    expect(screen.queryByText('a.mp4')).not.toBeInTheDocument();
  });

  it('maturity バッジを描画しない', () => {
    render(
      <ContentRowCompact
        product={{ ...mockProduct, maturity: 'r18' }}
        selection={defaultSelection}
      />
    );
    expect(screen.queryByText('r18')).not.toBeInTheDocument();
  });

  it('種別バッジを描画しない', () => {
    render(
      <ContentRowCompact product={{ ...mockProduct, type: 'manga' }} selection={defaultSelection} />
    );
    expect(screen.queryByText('manga')).not.toBeInTheDocument();
  });
});
