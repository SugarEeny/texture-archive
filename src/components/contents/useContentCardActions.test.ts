import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook } from '@testing-library/react';
import { useContentCardActions } from './useContentCardActions';
import { createMockPurchaseContent } from '../../test-utils/mockContent';
import type { CardActiveItem } from '../../utils/cardActiveItem';

const mockNavigate = vi.fn();
let mockLocation = { pathname: '/contents', search: '' };
vi.mock('react-router-dom', () => ({
  useNavigate: () => mockNavigate,
  useLocation: () => mockLocation
}));

let mockProcessing: import('../../hooks/useProcessingStatus').ProcessingInfo | null = null;
vi.mock('../../hooks/useProcessingStatus', () => ({
  useProcessingStatus: () => mockProcessing
}));

function makeItem(overrides: Partial<CardActiveItem> = {}): CardActiveItem {
  return {
    id: 5,
    contentTypeId: 'manga',
    thumbnailUrl: null,
    title: 'item',
    progressPercent: null,
    positionPercent: null,
    isCompleted: false,
    lastReadPosition: null,
    lastReadFileIndex: null,
    currentFileLength: null,
    fileCount: 1,
    files: [],
    ...overrides
  };
}

function click() {
  return {
    stopPropagation: vi.fn(),
    metaKey: false,
    ctrlKey: false,
    shiftKey: false
  } as unknown as React.MouseEvent;
}

describe('useContentCardActions - handleThumbnailClick', () => {
  beforeEach(() => {
    mockNavigate.mockClear();
    mockLocation = { pathname: '/contents', search: '' };
  });

  // ビューアー非対応タイプはサムネクリックでも詳細ページへ落ちるため、
  // タイトルクリックと同じくビューの文脈を引き継ぐ必要がある
  it('カスタムビューで一覧を見ているとき、詳細へ落ちる遷移には view を引き継ぐ', () => {
    mockLocation = { pathname: '/contents', search: '?view=view-1&ct=manga' };
    const product = createMockPurchaseContent({ id: 1, type: 'manga' });
    const { result } = renderHook(() => useContentCardActions(product));
    result.current.handleThumbnailClick(click(), makeItem({ id: 7, contentTypeId: 'game' }));
    expect(mockNavigate).toHaveBeenCalledWith('/contents/7?view=view-1');
  });

  it('ビューアー URL には view を付けない（ビューアーは一覧の文脈を持たない）', () => {
    mockLocation = { pathname: '/contents', search: '?view=view-1' };
    const product = createMockPurchaseContent({ id: 1, type: 'manga', lastReadPosition: 3 });
    const { result } = renderHook(() => useContentCardActions(product));
    result.current.handleThumbnailClick(click());
    expect(mockNavigate).toHaveBeenCalledWith('/contents/1/view?page=3');
  });

  it('item省略時: 本体(product)の情報でナビゲートする', () => {
    const product = createMockPurchaseContent({ id: 1, type: 'manga', lastReadPosition: 3 });
    const { result } = renderHook(() => useContentCardActions(product));
    result.current.handleThumbnailClick(click());
    expect(mockNavigate).toHaveBeenCalledWith('/contents/1/view?page=3');
  });

  it('画像系バリアント選択中: そのバリアントのビューアーURLへ遷移する（進捗なし）', () => {
    const product = createMockPurchaseContent({ id: 1, type: 'manga' });
    const { result } = renderHook(() => useContentCardActions(product));
    result.current.handleThumbnailClick(click(), makeItem({ id: 5, contentTypeId: 'manga' }));
    expect(mockNavigate).toHaveBeenCalledWith('/contents/5/view');
  });

  it('画像系バリアント選択中: 進捗があればそのバリアントの page で遷移する', () => {
    const product = createMockPurchaseContent({ id: 1, type: 'manga' });
    const { result } = renderHook(() => useContentCardActions(product));
    result.current.handleThumbnailClick(
      click(),
      makeItem({ id: 5, contentTypeId: 'manga', lastReadPosition: 4 })
    );
    expect(mockNavigate).toHaveBeenCalledWith('/contents/5/view?page=4');
  });

  it('単一ファイル動画バリアント選択中: page なしでそのバリアントのビューアーURLへ遷移する', () => {
    const product = createMockPurchaseContent({ id: 1, type: 'manga' });
    const { result } = renderHook(() => useContentCardActions(product));
    result.current.handleThumbnailClick(
      click(),
      makeItem({ id: 6, contentTypeId: 'video', fileCount: 1, lastReadPosition: 4000 })
    );
    expect(mockNavigate).toHaveBeenCalledWith('/contents/6/view');
  });

  it('複数ファイル動画バリアント選択中: per-file 進捗があれば file+t で遷移する', () => {
    const product = createMockPurchaseContent({ id: 1, type: 'manga' });
    const { result } = renderHook(() => useContentCardActions(product));
    result.current.handleThumbnailClick(
      click(),
      makeItem({
        id: 6,
        contentTypeId: 'video',
        fileCount: 2,
        lastReadFileIndex: 1,
        lastReadPosition: 4000
      })
    );
    expect(mockNavigate).toHaveBeenCalledWith('/contents/6/view?file=1&t=4000');
  });

  it('複数ファイル動画バリアント選択中: 進捗なしなら file/t なしで遷移する', () => {
    const product = createMockPurchaseContent({ id: 1, type: 'manga' });
    const { result } = renderHook(() => useContentCardActions(product));
    result.current.handleThumbnailClick(
      click(),
      makeItem({ id: 6, contentTypeId: 'video', fileCount: 2 })
    );
    expect(mockNavigate).toHaveBeenCalledWith('/contents/6/view');
  });

  it('ビューアー非対応タイプのバリアント選択中: 詳細ページへ遷移する', () => {
    const product = createMockPurchaseContent({ id: 1, type: 'manga' });
    const { result } = renderHook(() => useContentCardActions(product));
    result.current.handleThumbnailClick(click(), makeItem({ id: 7, contentTypeId: 'game' }));
    expect(mockNavigate).toHaveBeenCalledWith('/contents/7');
  });

  it('文章（novel）: ファイルがあればビューアーURLへ遷移する（進捗から自動復帰）', () => {
    const product = createMockPurchaseContent({ id: 1, type: 'novel' });
    const { result } = renderHook(() => useContentCardActions(product));
    result.current.handleThumbnailClick(
      click(),
      makeItem({ id: 9, contentTypeId: 'novel', fileCount: 1, lastReadPosition: 1200 })
    );
    expect(mockNavigate).toHaveBeenCalledWith('/contents/9/view');
  });

  it('文章（novel）: ファイルが無ければ（Web小説）詳細ページへ遷移する', () => {
    const product = createMockPurchaseContent({ id: 1, type: 'novel' });
    const { result } = renderHook(() => useContentCardActions(product));
    result.current.handleThumbnailClick(
      click(),
      makeItem({ id: 9, contentTypeId: 'novel', fileCount: 0 })
    );
    expect(mockNavigate).toHaveBeenCalledWith('/contents/9');
  });

  it('単一トラック音声: page なしでビューアーURLへ遷移する（自動再開）', () => {
    const product = createMockPurchaseContent({ id: 1, type: 'audio' });
    const { result } = renderHook(() => useContentCardActions(product));
    result.current.handleThumbnailClick(
      click(),
      makeItem({ id: 8, contentTypeId: 'audio', fileCount: 1, lastReadPosition: 4000 })
    );
    expect(mockNavigate).toHaveBeenCalledWith('/contents/8/view');
  });

  it('複数トラック音声: per-file 進捗があれば file+t で遷移する', () => {
    const product = createMockPurchaseContent({ id: 1, type: 'voice' });
    const { result } = renderHook(() => useContentCardActions(product));
    result.current.handleThumbnailClick(
      click(),
      makeItem({
        id: 8,
        contentTypeId: 'voice',
        fileCount: 3,
        lastReadFileIndex: 2,
        lastReadPosition: 15000
      })
    );
    expect(mockNavigate).toHaveBeenCalledWith('/contents/8/view?file=2&t=15000');
  });
});

describe('useContentCardActions - handleContextMenuOpen 外側クリック遮断', () => {
  afterEach(() => {
    document.body.style.pointerEvents = '';
  });

  it('メニューを開くと body の pointer-events が none になり、閉じると復元される', () => {
    const product = createMockPurchaseContent({ id: 1 });
    const { result } = renderHook(() => useContentCardActions(product));
    result.current.handleContextMenuOpen(true);
    expect(document.body.style.pointerEvents).toBe('none');
    result.current.handleContextMenuOpen(false);
    expect(document.body.style.pointerEvents).toBe('');
  });

  it('メニューを開いたままアンマウントされても body が復元される', () => {
    const product = createMockPurchaseContent({ id: 1 });
    const { result, unmount } = renderHook(() => useContentCardActions(product));
    result.current.handleContextMenuOpen(true);
    unmount();
    expect(document.body.style.pointerEvents).toBe('');
  });
});

describe('useContentCardActions - handleSeek/getSeekLabel/handleSeekFile', () => {
  beforeEach(() => {
    mockNavigate.mockClear();
  });

  it('handleSeek: manga バリアントは computeSeekPage の結果で page 遷移する', () => {
    const product = createMockPurchaseContent({ id: 1 });
    const { result } = renderHook(() => useContentCardActions(product));
    result.current.handleSeek(
      50,
      makeItem({ id: 5, contentTypeId: 'manga', currentFileLength: 100 })
    );
    expect(mockNavigate).toHaveBeenCalledWith('/contents/5/view?page=50');
  });

  it('handleSeek: video バリアントは computeSeekMs の結果で t+seek 遷移する', () => {
    const product = createMockPurchaseContent({ id: 1 });
    const { result } = renderHook(() => useContentCardActions(product));
    result.current.handleSeek(
      50,
      makeItem({ id: 6, contentTypeId: 'video', currentFileLength: 60000 })
    );
    expect(mockNavigate).toHaveBeenCalledWith('/contents/6/view?t=30000&seek=1');
  });

  it('handleSeek: novel バリアントは computeSeekOffset の結果で pos 遷移する', () => {
    const product = createMockPurchaseContent({ id: 1 });
    const { result } = renderHook(() => useContentCardActions(product));
    result.current.handleSeek(
      50,
      makeItem({ id: 7, contentTypeId: 'novel', currentFileLength: 1000 })
    );
    expect(mockNavigate).toHaveBeenCalledWith('/contents/7/view?pos=500');
  });

  it('handleSeek: novel で総文字数が未確定なら遷移しない', () => {
    const product = createMockPurchaseContent({ id: 1 });
    const { result } = renderHook(() => useContentCardActions(product));
    result.current.handleSeek(
      50,
      makeItem({ id: 7, contentTypeId: 'novel', currentFileLength: null })
    );
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it('handleSeek: item省略時は本体の情報を使う', () => {
    const product = createMockPurchaseContent({
      id: 1,
      type: 'video',
      currentFileLength: 60000
    });
    const { result } = renderHook(() => useContentCardActions(product));
    result.current.handleSeek(50);
    expect(mockNavigate).toHaveBeenCalledWith('/contents/1/view?t=30000&seek=1');
  });

  it('getSeekLabel: バリアントの contentTypeId/fileCount/currentFileLength でラベルを組む', () => {
    const product = createMockPurchaseContent({ id: 1 });
    const { result } = renderHook(() => useContentCardActions(product));
    const label = result.current.getSeekLabel(
      50,
      makeItem({ contentTypeId: 'video', currentFileLength: 60000 })
    );
    expect(label).toBe('0:30 / 1:00');
  });

  it('handleSeekFile: seek:true 指定でバリアントの id へ file+t+seek 遷移する（長押しスクラブ相当）', () => {
    const product = createMockPurchaseContent({ id: 1 });
    const { result } = renderHook(() => useContentCardActions(product));
    result.current.handleSeekFile(1, 45000, true, makeItem({ id: 6, contentTypeId: 'video' }));
    expect(mockNavigate).toHaveBeenCalledWith('/contents/6/view?file=1&t=45000&seek=1');
  });

  it('handleSeekFile: seek:false 指定では seek クエリを付けない（行クリックのキャッシュ位置再開相当）', () => {
    const product = createMockPurchaseContent({ id: 1 });
    const { result } = renderHook(() => useContentCardActions(product));
    result.current.handleSeekFile(1, 45000, false, makeItem({ id: 6, contentTypeId: 'video' }));
    expect(mockNavigate).toHaveBeenCalledWith('/contents/6/view?file=1&t=45000');
  });

  it('handleSeek: audio は computeSeekMs の結果で t+seek 遷移する', () => {
    const product = createMockPurchaseContent({ id: 1 });
    const { result } = renderHook(() => useContentCardActions(product));
    result.current.handleSeek(
      50,
      makeItem({ id: 8, contentTypeId: 'audio', currentFileLength: 180000 })
    );
    expect(mockNavigate).toHaveBeenCalledWith('/contents/8/view?t=90000&seek=1');
  });
});

// サーバーが 409 で止める作品は一覧から開かない（スピナーは出ているので見た目は変えない）
describe('useContentCardActions - 処理中の作品', () => {
  beforeEach(() => {
    mockNavigate.mockClear();
    mockLocation = { pathname: '/contents', search: '' };
  });
  afterEach(() => {
    mockProcessing = null;
  });

  function processing(blocksAccess: boolean) {
    mockProcessing = { status: 'uploading', progress: 10, label: 'x', blocksAccess };
  }

  it('開けない間はカード・サムネ・シーク・ファイル行のどれでも遷移しない', () => {
    processing(true);
    const product = createMockPurchaseContent({ id: 1, type: 'manga' });
    const { result } = renderHook(() => useContentCardActions(product));
    result.current.handleClick(click());
    result.current.handleThumbnailClick(click());
    result.current.handleSeek(50, makeItem({ fileCount: 10 }));
    result.current.handleSeekFile(0, 1000, true);
    result.current.onNavigate();
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it('処理中でも開いてよい状態（編集の転送中・失敗）なら遷移する', () => {
    processing(false);
    const product = createMockPurchaseContent({ id: 1, type: 'manga' });
    const { result } = renderHook(() => useContentCardActions(product));
    result.current.handleClick(click());
    expect(mockNavigate).toHaveBeenCalledWith('/contents/1');
  });
});
