import { render, screen, fireEvent, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import React from 'react';
import type { ProcessingInfo } from '../../hooks/useProcessingStatus';

const mockUseProcessingStatus = vi.fn<() => ProcessingInfo | null>(() => null);
vi.mock('../../hooks/useProcessingStatus', () => ({
  useProcessingStatus: () => mockUseProcessingStatus()
}));

const mockNavigate = vi.fn();
let mockLocation = { pathname: '/contents', search: '' };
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

let capturedOnEdit: (() => void) | undefined = undefined;
vi.mock('./ContentCardMenu', () => ({
  ContentCardContextMenuContent: () => null,
  ContentCardBatchContextMenuContent: () => null,
  ContentCardMenuContent: ({ onEdit }: { onEdit?: () => void }) => {
    capturedOnEdit = onEdit;
    return null;
  }
}));

let capturedOnSeek: ((pct: number) => void) | undefined = undefined;
let capturedFormatSeekLabel: ((pct: number) => string | null) | undefined = undefined;
let capturedFiles:
  { fileIndex: number; fileName: string | null; length: number | null }[] | undefined = undefined;
vi.mock('../ContentProgressBar', () => ({
  ContentProgressBar: ({
    onSeek,
    formatSeekLabel,
    files
  }: {
    onSeek?: (pct: number) => void;
    formatSeekLabel?: (pct: number) => string | null;
    files?: { fileIndex: number; fileName: string | null; length: number | null }[];
  }) => {
    capturedOnSeek = onSeek;
    capturedFormatSeekLabel = formatSeekLabel;
    capturedFiles = files;
    return null;
  }
}));

// TrackList は複数ファイル動画で onSeekFile を受け取る
let capturedOnSeekFile: ((fileIndex: number, ms: number, seek: boolean) => void) | undefined =
  undefined;
let capturedTrackListOpen: boolean | undefined = undefined;
vi.mock('./TrackList', () => ({
  TrackList: ({
    onSeekFile,
    open
  }: {
    files: unknown[];
    onSeekFile: (fileIndex: number, ms: number, seek: boolean) => void;
    lastReadFileIndex?: number | null;
    open?: boolean;
  }) => {
    capturedOnSeekFile = onSeekFile;
    capturedTrackListOpen = open;
    return null;
  }
}));

import ContentCard from './ContentCard';
import type { Content } from '../../types/ui';
import { resetCardVariantStoreForTest } from '../../utils/cardVariantStore';

// カード（CardThumbnail）はバリアント表示位置をモジュールストアから読むため、毎テスト初期化する
beforeEach(() => {
  resetCardVariantStoreForTest();
  mockLocation = { pathname: '/contents', search: '' };
});

const commonFields = {
  id: 1,
  title: 'テストコンテンツ',
  platformName: 'テストプラットフォーム',
  creatorList: [] as Content['creatorList'],
  tags: [] as Content['tags'],
  price: 1000,
  rating: null,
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
  createdAt: '2024-01-01T00:00:00.000Z',
  updatedAt: '2024-01-01T00:00:00.000Z'
};

const mockProduct: Content = {
  ...commonFields,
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

describe('ContentCardInfo 著者表示', () => {
  it('purchase コンテンツは publisherName を表示する', () => {
    render(<ContentCard product={mockProduct} selection={defaultSelection} />);
    expect(screen.getByText('テスト出版社')).toBeInTheDocument();
  });

  it('socialMedia コンテンツは socialMediaAuthorName を表示する', () => {
    const product: Content = {
      ...commonFields,
      platformType: 'social_media',
      socialMediaAuthorName: 'WEB作者名'
    };
    render(<ContentCard product={product} selection={defaultSelection} />);
    expect(screen.getByText('WEB作者名')).toBeInTheDocument();
  });

  it('subscription コンテンツは subscriptionAuthorName を表示する', () => {
    const product: Content = {
      ...commonFields,
      platformType: 'subscription',
      subscriptionAuthorName: 'サブスク作者名'
    };
    render(<ContentCard product={product} selection={defaultSelection} />);
    expect(screen.getByText('サブスク作者名')).toBeInTheDocument();
  });
});

describe('ContentCard selection', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('isSelected=true で article 要素に選択枠が付く', () => {
    render(
      <ContentCard
        product={mockProduct}
        selection={{
          ...defaultSelection,
          isSelected: true,
          selectionModeRef: { current: true } as React.RefObject<boolean>
        }}
      />
    );
    const article = screen.getByRole('article');
    expect(article.className).toContain('outline-primary');
  });

  it('isSelected=true でチェックマークバッジが表示される', () => {
    render(
      <ContentCard
        product={mockProduct}
        selection={{
          ...defaultSelection,
          isSelected: true,
          selectionModeRef: { current: true } as React.RefObject<boolean>
        }}
      />
    );
    expect(screen.getByLabelText('選択済み')).toBeInTheDocument();
  });

  it('isSelected=false でリングクラスが付かない', () => {
    render(<ContentCard product={mockProduct} selection={defaultSelection} />);
    const article = screen.getByRole('article');
    expect(article.className).not.toContain('outline-primary');
  });

  it('Cmd+click → onSelect が呼ばれ navigate しない', () => {
    const onSelect = vi.fn().mockReturnValue(true);
    render(<ContentCard product={mockProduct} selection={{ ...defaultSelection, onSelect }} />);
    const article = screen.getByRole('article');
    fireEvent.click(article, { metaKey: true });
    expect(onSelect).toHaveBeenCalled();
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it('selectionMode=true の通常click → onSelect が呼ばれる', () => {
    const onSelect = vi.fn().mockReturnValue(true);
    render(
      <ContentCard
        product={mockProduct}
        selection={{
          ...defaultSelection,
          selectionModeRef: { current: true } as React.RefObject<boolean>,
          onSelect
        }}
      />
    );
    const article = screen.getByRole('article');
    fireEvent.click(article);
    expect(onSelect).toHaveBeenCalled();
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it('selectionMode=false の通常click → navigate する（onSelect は呼ばれない）', () => {
    const onSelect = vi.fn();
    render(<ContentCard product={mockProduct} selection={{ ...defaultSelection, onSelect }} />);
    const article = screen.getByRole('article');
    fireEvent.click(article);
    expect(onSelect).not.toHaveBeenCalled();
    expect(mockNavigate).toHaveBeenCalledWith('/contents/1');
  });

  // サイドバーが「このビュー経由で開いた作品」と判断できるようにする
  it('カスタムビューで一覧を見ているとき、詳細への遷移に view を引き継ぐ', () => {
    mockLocation = { pathname: '/contents', search: '?view=view-1&ct=manga' };
    render(<ContentCard product={mockProduct} />);
    fireEvent.click(screen.getByRole('article'));
    expect(mockNavigate).toHaveBeenCalledWith('/contents/1?view=view-1');
  });

  it('selectionMode=true のときサムネクリックで onSelect が呼ばれ navigate しない（進捗ありでも同様）', () => {
    const onSelect = vi.fn().mockReturnValue(true);
    render(
      <ContentCard
        product={{ ...mockProduct, lastReadPosition: 5 }}
        selection={{
          ...defaultSelection,
          selectionModeRef: { current: true } as React.RefObject<boolean>,
          onSelect
        }}
      />
    );
    fireEvent.click(screen.getByTestId('card-thumbnail'));
    expect(onSelect).toHaveBeenCalled();
    expect(mockNavigate).not.toHaveBeenCalled();
  });
});

// ゴミ箱は「操作の対象」を選ぶ場で「読む対象」を選ぶ場ではない。詳細・ビューアーへの
// 遷移経路を塞ぎ、クリックは常に選択に倒す
describe('ContentCard ゴミ箱（/trash）', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockLocation = { pathname: '/trash', search: '' };
  });

  afterEach(() => {
    mockLocation = { pathname: '/contents', search: '' };
  });

  it('選択モードでない素の click でも onSelect が呼ばれ navigate しない', () => {
    const onSelect = vi.fn().mockReturnValue(true);
    render(<ContentCard product={mockProduct} selection={{ ...defaultSelection, onSelect }} />);
    fireEvent.click(screen.getByRole('article'));
    expect(onSelect).toHaveBeenCalled();
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it('サムネクリックでもビューアーへ遷移せず選択になる', () => {
    const onSelect = vi.fn().mockReturnValue(true);
    render(
      <ContentCard
        product={{ ...mockProduct, lastReadPosition: 5 }}
        selection={{ ...defaultSelection, onSelect }}
      />
    );
    fireEvent.click(screen.getByTestId('card-thumbnail'));
    expect(onSelect).toHaveBeenCalled();
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it('進捗バーのシークを渡さない（誤って再生位置へ飛ばさない）', () => {
    render(<ContentCard product={{ ...mockProduct, type: 'video', fileCount: 1 }} />);
    expect(capturedOnSeek).toBeUndefined();
  });
});

describe('ContentCard 長押しガード', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    capturedOnOpenChange = undefined;
  });

  it('article に select-none クラスが付く（ネイティブ長押し抑止）', () => {
    render(<ContentCard product={mockProduct} selection={defaultSelection} />);
    expect(screen.getByRole('article').className).toContain('select-none');
  });

  it('コンテキストメニューが開いた直後の click は navigate を抑止する', () => {
    render(<ContentCard product={mockProduct} selection={defaultSelection} />);
    // 長押し → メニューが開く（onOpenChange(true)）
    act(() => capturedOnOpenChange?.(true));
    fireEvent.click(screen.getByRole('article'));
    expect(mockNavigate).not.toHaveBeenCalled();
  });
});

describe('ContentCard 長押し拡大アニメーション', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    capturedOnOpenChange = undefined;
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('touch 長押しで一定時間後にカードを拡大し、メニュー open で解除する', () => {
    render(<ContentCard product={mockProduct} selection={defaultSelection} />);
    const article = screen.getByRole('article');
    fireEvent.pointerDown(article, { pointerType: 'touch', clientX: 10, clientY: 20 });
    // 遅延前は拡大しない
    expect(article.style.transform).toBe('');
    act(() => {
      vi.advanceTimersByTime(250);
    });
    expect(article.style.transform).toContain('scale(1.05)');
    // メニューが開いたら元に戻る
    act(() => capturedOnOpenChange?.(true));
    expect(article.style.transform).toBe('');
  });
});

describe('ContentCard サムネクリック', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockUseProcessingStatus.mockReturnValue(null);
  });

  it('画像系（manga）のサムネクリックで進捗なし→最初からビューアーに遷移する', () => {
    render(<ContentCard product={mockProduct} selection={defaultSelection} />);
    const thumb = screen.getByTestId('card-thumbnail');
    fireEvent.click(thumb);
    expect(mockNavigate).toHaveBeenCalledWith('/contents/1/view');
  });

  it('画像系（manga）のサムネクリックで進捗あり→続きからビューアーに遷移する', () => {
    render(
      <ContentCard product={{ ...mockProduct, lastReadPosition: 7 }} selection={defaultSelection} />
    );
    const thumb = screen.getByTestId('card-thumbnail');
    fireEvent.click(thumb);
    expect(mockNavigate).toHaveBeenCalledWith('/contents/1/view?page=7');
  });

  it('video のサムネクリックでビューアーに遷移する（自動再開）', () => {
    render(
      <ContentCard product={{ ...mockProduct, type: 'video' }} selection={defaultSelection} />
    );
    const thumb = screen.getByTestId('card-thumbnail');
    fireEvent.click(thumb);
    expect(mockNavigate).toHaveBeenCalledWith('/contents/1/view');
  });

  it('video + 進捗あり → サムネクリックで /view（自動再開）に遷移する', () => {
    render(
      <ContentCard
        product={{ ...mockProduct, type: 'video', lastReadPosition: 30000 }}
        selection={defaultSelection}
      />
    );
    fireEvent.click(screen.getByTestId('card-thumbnail'));
    expect(mockNavigate).toHaveBeenCalledWith('/contents/1/view');
  });

  it('novel（ファイルあり）のサムネクリックでビューアーに遷移する（進捗から自動復帰）', () => {
    render(
      <ContentCard
        product={{ ...mockProduct, type: 'novel', fileCount: 1, lastReadPosition: 1200 }}
        selection={defaultSelection}
      />
    );
    fireEvent.click(screen.getByTestId('card-thumbnail'));
    expect(mockNavigate).toHaveBeenCalledWith('/contents/1/view');
  });

  it('novel でもファイルが無ければ（Web小説）詳細ページへ遷移する', () => {
    render(
      <ContentCard
        product={{ ...mockProduct, type: 'novel', fileCount: 0 }}
        selection={defaultSelection}
      />
    );
    fireEvent.click(screen.getByTestId('card-thumbnail'));
    expect(mockNavigate).toHaveBeenCalledWith('/contents/1');
  });

  it('selectionMode=true の時はサムネクリックでも onSelect が呼ばれ /view に遷移しない', () => {
    const onSelect = vi.fn().mockReturnValue(true);
    render(
      <ContentCard
        product={mockProduct}
        selection={{
          ...defaultSelection,
          selectionModeRef: { current: true } as React.RefObject<boolean>,
          onSelect
        }}
      />
    );
    const thumb = screen.getByTestId('card-thumbnail');
    fireEvent.click(thumb);
    expect(onSelect).toHaveBeenCalled();
    expect(mockNavigate).not.toHaveBeenCalledWith('/contents/1/view');
  });

  it('Cmd+click ではサムネクリックでも onSelect が呼ばれ navigate は呼ばれない', () => {
    const onSelect = vi.fn().mockReturnValue(true);
    render(<ContentCard product={mockProduct} selection={{ ...defaultSelection, onSelect }} />);
    const thumb = screen.getByTestId('card-thumbnail');
    fireEvent.click(thumb, { metaKey: true });
    expect(onSelect).toHaveBeenCalled();
    expect(mockNavigate).not.toHaveBeenCalled();
  });
});

describe('ContentCard video seek（カード進捗バーからの任意位置再生）', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    capturedOnSeek = undefined;
    capturedFormatSeekLabel = undefined;
    capturedOnSeekFile = undefined; // TrackList から取得
    capturedFiles = undefined;
    mockUseProcessingStatus.mockReturnValue(null);
  });

  it('単一ファイル動画: onSeek が渡され、50%クリックで ?t=30000 に遷移する', () => {
    render(
      <ContentCard
        product={{ ...mockProduct, type: 'video', fileCount: 1, currentFileLength: 60000 }}
        selection={defaultSelection}
      />
    );
    expect(capturedOnSeek).toBeDefined();
    act(() => capturedOnSeek!(50));
    expect(mockNavigate).toHaveBeenCalledWith('/contents/1/view?t=30000&seek=1');
  });

  it('novel: onSeek が渡され、50%クリックで ?pos=（文字オフセット）に遷移する', () => {
    render(
      <ContentCard
        product={{ ...mockProduct, type: 'novel', fileCount: 1, currentFileLength: 1000 }}
        selection={defaultSelection}
      />
    );
    expect(capturedOnSeek).toBeDefined();
    act(() => capturedOnSeek!(50));
    expect(mockNavigate).toHaveBeenCalledWith('/contents/1/view?pos=500');
    expect(capturedFormatSeekLabel!(50)).toBe('50%');
  });

  it('novel: 総文字数が未確定なら onSeek は渡されない', () => {
    render(
      <ContentCard
        product={{ ...mockProduct, type: 'novel', fileCount: 1, currentFileLength: null }}
        selection={defaultSelection}
      />
    );
    expect(capturedOnSeek).toBeUndefined();
  });

  it('複数ファイル動画: onSeek が渡されない（単一ファイル API は無効）', () => {
    render(
      <ContentCard
        product={{
          ...mockProduct,
          type: 'video',
          fileCount: 2,
          currentFileLength: 60000,
          files: [
            { fileIndex: 0, fileName: 'a.mp4', length: 60000 },
            { fileIndex: 1, fileName: 'b.mp4', length: 90000 }
          ]
        }}
        selection={defaultSelection}
      />
    );
    expect(capturedOnSeek).toBeUndefined();
  });

  it('複数ファイル動画: onSeekFile と files が渡される', () => {
    render(
      <ContentCard
        product={{
          ...mockProduct,
          type: 'video',
          fileCount: 2,
          files: [
            { fileIndex: 0, fileName: 'a.mp4', length: 60000 },
            { fileIndex: 1, fileName: 'b.mp4', length: 90000 }
          ]
        }}
        selection={defaultSelection}
      />
    );
    expect(capturedOnSeekFile).toBeDefined();
    expect(capturedFiles).toHaveLength(2);
  });

  it('複数ファイル動画: onSeekFile(1, 45000, true) で ?file=1&t=45000&seek=1 に遷移する（長押しスクラブ）', () => {
    render(
      <ContentCard
        product={{
          ...mockProduct,
          type: 'video',
          fileCount: 2,
          files: [
            { fileIndex: 0, fileName: 'a.mp4', length: 60000 },
            { fileIndex: 1, fileName: 'b.mp4', length: 90000 }
          ]
        }}
        selection={defaultSelection}
      />
    );
    act(() => capturedOnSeekFile!(1, 45000, true));
    expect(mockNavigate).toHaveBeenCalledWith('/contents/1/view?file=1&t=45000&seek=1');
  });

  it('複数ファイル動画: onSeekFile(1, 45000, false) で ?file=1&t=45000 に遷移する（行クリックのキャッシュ位置再開）', () => {
    render(
      <ContentCard
        product={{
          ...mockProduct,
          type: 'video',
          fileCount: 2,
          files: [
            { fileIndex: 0, fileName: 'a.mp4', length: 60000 },
            { fileIndex: 1, fileName: 'b.mp4', length: 90000 }
          ]
        }}
        selection={defaultSelection}
      />
    );
    act(() => capturedOnSeekFile!(1, 45000, false));
    expect(mockNavigate).toHaveBeenCalledWith('/contents/1/view?file=1&t=45000');
  });

  it('単一ファイル動画: formatSeekLabel が渡されホバーラベルを返す', () => {
    render(
      <ContentCard
        product={{ ...mockProduct, type: 'video', fileCount: 1, currentFileLength: 60000 }}
        selection={defaultSelection}
      />
    );
    expect(capturedFormatSeekLabel).toBeDefined();
    expect(capturedFormatSeekLabel!(50)).toBe('0:30 / 1:00');
  });

  it('currentFileLength=null の単一ファイル動画: onSeek は定義されるが null を渡すとナビゲートしない', () => {
    render(
      <ContentCard
        product={{ ...mockProduct, type: 'video', fileCount: 1, currentFileLength: null }}
        selection={defaultSelection}
      />
    );
    // currentFileLength=null → computeSeekMs が null → navigate 呼ばれない
    act(() => capturedOnSeek!(50));
    expect(mockNavigate).not.toHaveBeenCalled();
  });
});

describe('ContentCard 処理中ガード', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockUseProcessingStatus.mockReturnValue(null);
    capturedOnEdit = undefined;
  });

  it('処理中でない場合は onEdit が ContentCardMenuContent に渡される', () => {
    render(<ContentCard product={mockProduct} selection={defaultSelection} />);
    expect(capturedOnEdit).toBeDefined();
  });

  it('処理中のときは onEdit が ContentCardMenuContent に渡されない', () => {
    mockUseProcessingStatus.mockReturnValue({
      status: 'uploading',
      progress: 50,
      label: 'アップロード中 50%'
    });
    render(<ContentCard product={mockProduct} selection={defaultSelection} />);
    expect(capturedOnEdit).toBeUndefined();
  });
});

describe('コンテキストメニュー中のトラック一覧', () => {
  const multiTrack: Content = {
    ...mockProduct,
    type: 'audio',
    fileCount: 2,
    files: [
      { fileIndex: 0, fileName: '01.mp3', length: 60000 },
      { fileIndex: 1, fileName: '02.mp3', length: 90000 }
    ]
  };

  // メニューを開くと body の pointer-events が切られ、マウスを動かさなくても pointerleave が来る。
  // ここで閉じると、続けて別のトラックをキューへ入れるたびに開き直しになる
  it('メニューを開いている間は pointerleave やメニュー項目の押下で閉じず、閉じた後は再び離れると閉じる', () => {
    render(<ContentCard product={multiTrack} />);
    const thumb = screen.getByTestId('card-thumbnail');
    fireEvent.click(thumb);
    expect(capturedTrackListOpen).toBe(true);

    act(() => capturedOnOpenChange?.(true));
    fireEvent.pointerLeave(thumb, { pointerType: 'mouse' });
    fireEvent.pointerDown(document.body);
    expect(capturedTrackListOpen).toBe(true);

    act(() => capturedOnOpenChange?.(false));
    expect(capturedTrackListOpen).toBe(true);
    fireEvent.pointerLeave(thumb, { pointerType: 'mouse' });
    expect(capturedTrackListOpen).toBe(false);
  });
});
