import { render, screen, fireEvent, within } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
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

import ContentRow from './ContentRow';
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

describe('ContentRow: 新着バッジ', () => {
  it('新着の作品ではサムネ左下に「新着」が出る', async () => {
    await seedNewBadgeSetting();
    render(
      <ContentRow
        product={{ ...mockProduct, createdAt: new Date().toISOString() }}
        selection={defaultSelection}
      />
    );
    expect(screen.getByText('新着')).toHaveClass('absolute', 'bottom-1.5', 'left-1.5');
  });
});

describe('ContentRow: 情報の描画', () => {
  it('タイトル・作者・プラットフォーム・価格・評価・追加日を表示する', () => {
    render(<ContentRow product={mockProduct} selection={defaultSelection} />);
    expect(screen.getByText('テストコンテンツ')).toBeInTheDocument();
    expect(screen.getByText('テスト出版社')).toBeInTheDocument();
    expect(screen.getByTestId('platform-name')).toHaveTextContent('テストプラットフォーム');
    expect(screen.getByTestId('price')).toHaveTextContent('¥1,000');
    expect(screen.getByTestId('added-at')).toBeInTheDocument();
  });
});

describe('ContentRow: ゴミ箱', () => {
  afterEach(() => {
    mockLocation.pathname = '/contents';
  });

  it('/trash では追加日でなく削除日を出す', () => {
    mockLocation.pathname = '/trash';
    const trashed: Content = { ...mockProduct, deletedAt: '2024-05-06T00:00:00.000Z' };
    render(<ContentRow product={trashed} selection={defaultSelection} />);
    expect(screen.getByTestId('deleted-at')).toBeInTheDocument();
    expect(screen.queryByTestId('added-at')).not.toBeInTheDocument();
  });
});

describe('ContentRow: サムネ上の★と選択チェック', () => {
  it('右端の列（row-badge-column）は持たない', () => {
    render(<ContentRow product={mockProduct} selection={defaultSelection} />);
    expect(screen.queryByTestId('row-badge-column')).not.toBeInTheDocument();
  });

  it('★はサムネの枠の中の右上に重ねる（z-10）', () => {
    render(<ContentRow product={mockProduct} selection={defaultSelection} />);
    const slot = screen.getByTestId('row-thumb-star-slot');
    expect(slot.className).toContain('absolute');
    expect(slot.className).toContain('top-1.5');
    expect(slot.className).toContain('right-1.5');
    expect(slot.className).toContain('z-10');
    expect(within(slot).getByLabelText('お気に入りに追加')).toBeInTheDocument();
    expect(screen.getByTestId('row-thumbnail').parentElement).toContainElement(slot);
  });

  it('★を押しても行は遷移しない', () => {
    render(<ContentRow product={mockProduct} selection={defaultSelection} />);
    fireEvent.click(screen.getByLabelText('お気に入りに追加'));
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it('未選択ではチェックを出さない', () => {
    render(<ContentRow product={mockProduct} selection={defaultSelection} />);
    expect(screen.queryByLabelText('選択済み')).not.toBeInTheDocument();
  });

  it('選択中は左上にチェックの丸を出し、★も右上に残す', () => {
    render(
      <ContentRow product={mockProduct} selection={{ ...defaultSelection, isSelected: true }} />
    );
    const check = screen.getByTestId('row-thumb-check-slot');
    expect(check.className).toContain('absolute');
    expect(check.className).toContain('top-1.5');
    expect(check.className).toContain('left-1.5');
    expect(check.className).toContain('z-10');
    expect(within(check).getByLabelText('選択済み')).toBeInTheDocument();
    expect(
      within(screen.getByTestId('row-thumb-star-slot')).getByLabelText('お気に入りに追加')
    ).toBeInTheDocument();
  });
});

describe('ContentRow: 狭い幅（コンテナ 560px 未満）で本文の下に積む', () => {
  it('article が @container を持つ', () => {
    render(<ContentRow product={mockProduct} selection={defaultSelection} />);
    expect(screen.getByRole('article').className).toContain('@container');
  });

  it('サムネは size-28 で、狭い幅では size-27（108px = 日付の下の空きを埋める）になる', () => {
    render(<ContentRow product={mockProduct} selection={defaultSelection} />);
    const cls = screen.getByTestId('row-thumbnail').className;
    expect(cls).toContain('size-28');
    expect(cls).toContain('@max-[560px]:size-27');
  });

  it('右のサイドバーは狭い幅で隠す', () => {
    render(<ContentRow product={mockProduct} selection={defaultSelection} />);
    const sidebar = screen.getByTestId('platform-name').parentElement;
    expect(sidebar?.className).toContain('@max-[560px]:hidden');
  });

  it('タイトルと評価・価格の横 1 行は row-info の中にある', () => {
    render(<ContentRow product={mockProduct} selection={defaultSelection} />);
    const info = screen.getByTestId('row-info');
    expect(within(info).getByTestId('row-title')).toBeInTheDocument();
    expect(within(info).getByTestId('row-inline-meta')).toBeInTheDocument();
  });

  it('狭い幅の日付は本文でなくサムネの下（サムネと同じ列）に置く', () => {
    render(<ContentRow product={mockProduct} selection={defaultSelection} />);
    const date = screen.getByTestId('inline-added-at');
    expect(within(screen.getByTestId('row-info')).queryByTestId('inline-added-at')).toBeNull();
    // サムネは★用の relative 枠で包まれるので、その枠の親（縦積みの列）が日付と同じ
    expect(date.parentElement).toBe(
      screen.getByTestId('row-thumbnail').parentElement?.parentElement
    );
  });

  it('クリエイタータグの行だけ狭い幅で隠し、作品タグの行は残す', () => {
    const product: Content = {
      ...mockProduct,
      creatorList: [{ id: 1, name: '作者A', roleId: 'original', roleName: '原作' }],
      tags: [{ id: 1, name: 'タグA' }]
    };
    render(<ContentRow product={product} selection={defaultSelection} />);
    const creatorRow = screen.getByText('原作: 作者A').parentElement;
    const tagRow = screen.getByText('タグA').parentElement;
    expect(creatorRow?.className).toContain('@max-[560px]:hidden');
    expect(tagRow?.className).not.toContain('@max-[560px]:hidden');
  });
});

describe('ContentRow: クリック遷移', () => {
  it('通常クリックで /contents/:id へ遷移する', () => {
    render(<ContentRow product={mockProduct} selection={defaultSelection} />);
    fireEvent.click(screen.getByRole('article'));
    expect(mockNavigate).toHaveBeenCalledWith('/contents/1');
  });

  it('選択モード中はクリックが選択トグルになり navigate しない', () => {
    const onSelect = vi.fn().mockReturnValue(true);
    render(
      <ContentRow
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
      <ContentRow product={mockProduct} selection={{ ...defaultSelection, isSelected: true }} />
    );
    // 選択枠はオーバーレイ要素で描く（list は gap が常に 0 で、article 自身の外側リングだと
    // 下辺が次の行に上書きされる。ContentRowShell の SELECTION_FRAME_CLASS 参照）
    expect(screen.getByTestId('selection-frame')).toBeInTheDocument();
    expect(screen.getByLabelText('選択済み')).toBeInTheDocument();
  });
});

describe('ContentRow: 右クリックメニュー', () => {
  it('コンテキストメニューが描画される', () => {
    render(<ContentRow product={mockProduct} selection={defaultSelection} />);
    expect(menuRendered).toBe(true);
  });

  it('メニューが開いた直後の click は navigate を抑止する（長押しガード）', () => {
    render(<ContentRow product={mockProduct} selection={defaultSelection} />);
    capturedOnOpenChange?.(true);
    fireEvent.click(screen.getByRole('article'));
    expect(mockNavigate).not.toHaveBeenCalled();
  });
});

// サムネが小さく seek 操作に向かないため、進捗バーは出さない仕様（コンパクトと共通）
describe('ContentRow: 進捗バー', () => {
  it('progressPercent があっても進捗バーを表示しない', () => {
    render(
      <ContentRow product={{ ...mockProduct, progressPercent: 40 }} selection={defaultSelection} />
    );
    expect(screen.queryByRole('progressbar')).not.toBeInTheDocument();
  });
});

describe('ContentRow: サムネ表示', () => {
  it('正方形領域（size-28）を保ち、object-fit は表示設定の CSS 変数に従う', () => {
    render(
      <ContentRow
        product={{ ...mockProduct, thumbnailUrl: 'https://example.com/thumb.jpg' }}
        selection={defaultSelection}
      />
    );
    const thumb = screen.getByTestId('row-thumbnail');
    expect(thumb.className).toContain('size-28');
    const img = thumb.querySelector('img');
    expect(img?.className).toContain('ta-thumb-fit');
    expect(img?.className).not.toContain('object-cover');
    expect(img?.className).not.toContain('object-contain');
  });

  it('角丸はコンパクトより大きい rounded-xl を保つ', () => {
    render(
      <ContentRow
        product={{ ...mockProduct, thumbnailUrl: 'https://example.com/thumb.jpg' }}
        selection={defaultSelection}
      />
    );
    const thumb = screen.getByTestId('row-thumbnail');
    expect(thumb.className).toContain('rounded-xl');
    expect(thumb.className).not.toContain('rounded-sm');
  });

  it('img は種別に応じたグラデーションを下地に持つ（contain 時の余白がプレースホルダーと一致する）', () => {
    render(
      <ContentRow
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

  it('種別バッジと maturity バッジはサムネの外・情報エリアの先頭にあり、上端が揃う', () => {
    render(
      <ContentRow
        product={{ ...mockProduct, type: 'manga', maturity: 'r18' }}
        maturityName='R18'
        selection={defaultSelection}
      />
    );
    const thumb = screen.getByTestId('row-thumbnail');
    const badge = screen.getByText('manga');
    expect(thumb).not.toContainElement(badge);

    const info = screen.getByTestId('row-info');
    expect(info.className).toContain('justify-start');
    expect(info.firstElementChild).toContainElement(badge);
    expect(info.firstElementChild).toContainElement(screen.getByText('R18'));
  });

  it('種別バッジはページのテーマ配色になる（ダークモードで背景と同化する黒オーバーレイにしない）', () => {
    render(<ContentRow product={{ ...mockProduct, type: 'manga' }} selection={defaultSelection} />);
    const badge = screen.getByText('manga');
    expect(badge.className).toContain('bg-secondary');
    expect(badge.className).not.toContain('bg-black/60');
  });
});

// カードにはあるがリスト行では持たない機能の回帰ガード（サムネが小さく操作に向かないため）
describe('ContentRow: サムネの機能パリティ（回帰ガード）', () => {
  it('シークゾーンを描画しない（onSeek を渡していない）', () => {
    render(
      <ContentRow product={{ ...mockProduct, progressPercent: 40 }} selection={defaultSelection} />
    );
    expect(screen.queryByTestId('seek-zone')).not.toBeInTheDocument();
  });

  it('バリアントカルーセルの矢印を描画しない', () => {
    render(<ContentRow product={mockProduct} selection={defaultSelection} />);
    expect(screen.queryByLabelText('前のバリアント')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('次のバリアント')).not.toBeInTheDocument();
  });

  it('トラックリストを描画しない（複数ファイルでも）', () => {
    render(
      <ContentRow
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
});
