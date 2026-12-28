import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { ViewerCompletionOverlay } from './ViewerCompletionOverlay';
import type { CompletionListResolved } from '../../types/ui';
import { createMockContentDetail } from '../../test-utils/mockContentDetail';
import { buildViewerUrl } from '../../utils/viewerUrl';
import { api } from '../../services/api';

const CONTENT = createMockContentDetail({
  id: 1,
  title: '読了した作品',
  contentTypeId: 'manga',
  totalPages: 24,
  parentContent: null
});

const mockNavigate = vi.fn();
vi.mock('react-router-dom', () => ({
  useNavigate: () => mockNavigate
}));

const LIST_SERIES: CompletionListResolved = {
  id: 's',
  name: '同じシリーズ',
  relation: 'series',
  items: [{ id: 2, title: '2巻', thumbnailUrl: null, contentTypeId: 'manga', volNumber: 2 }]
};

const LIST_CREATOR: CompletionListResolved = {
  id: 'c',
  name: '同じ著者',
  relation: 'creator',
  items: [
    {
      id: 10,
      title: '別作品A',
      thumbnailUrl: '/api/media/10/thumbnail',
      contentTypeId: 'files',
      volNumber: null
    }
  ]
};

const loadedLists = [LIST_SERIES, LIST_CREATOR];

beforeEach(() => {
  mockNavigate.mockClear();
});

describe('ViewerCompletionOverlay', () => {
  it('open=false のとき何も表示しない', () => {
    render(
      <ViewerCompletionOverlay
        open={false}
        content={CONTENT}
        onClose={vi.fn()}
        onReturnToList={vi.fn()}
        onNavigate={mockNavigate}
      />
    );
    expect(screen.queryByText('同じシリーズ')).not.toBeInTheDocument();
  });

  it('lists が空のとき空状態が表示される', () => {
    render(
      <ViewerCompletionOverlay
        open={true}
        content={CONTENT}
        onClose={vi.fn()}
        onReturnToList={vi.fn()}
        onNavigate={mockNavigate}
        lists={[]}
      />
    );
    expect(screen.getByText('おつかれさまでした！')).toBeInTheDocument();
    // 空状態は自前の主ボタンを持つ。要約側の操作列も出すと同じボタンが 2 組並ぶ
    expect(screen.getAllByRole('button', { name: '閉じる' })).toHaveLength(1);
    expect(screen.getAllByRole('button', { name: '前のページに戻る' })).toHaveLength(1);
  });

  it('要約に題とページ数が出る', () => {
    render(
      <ViewerCompletionOverlay
        open={true}
        content={CONTENT}
        onClose={vi.fn()}
        onReturnToList={vi.fn()}
        onNavigate={mockNavigate}
        lists={[]}
      />
    );
    expect(screen.getByRole('heading', { name: '読了した作品' })).toBeInTheDocument();
    expect(screen.getByText('全24ページ')).toBeInTheDocument();
  });

  it('lists あり時にリスト名とアイテムが表示される', () => {
    render(
      <ViewerCompletionOverlay
        open={true}
        content={CONTENT}
        onClose={vi.fn()}
        onReturnToList={vi.fn()}
        onNavigate={mockNavigate}
        lists={loadedLists}
      />
    );
    expect(screen.getByText('同じシリーズ')).toBeInTheDocument();
    expect(screen.getAllByText('1件')).toHaveLength(2);
    expect(screen.getByText('2巻')).toBeInTheDocument();
    expect(screen.getByText('同じ著者')).toBeInTheDocument();
    expect(screen.getByText('別作品A')).toBeInTheDocument();
  });

  it('「閉じる」で onReturnToList が呼ばれ onClose は呼ばれない（Esc と同等）', () => {
    const onClose = vi.fn();
    const onReturnToList = vi.fn();
    render(
      <ViewerCompletionOverlay
        open={true}
        content={CONTENT}
        onClose={onClose}
        onReturnToList={onReturnToList}
        onNavigate={mockNavigate}
        lists={[LIST_SERIES]}
      />
    );
    fireEvent.click(screen.getByRole('button', { name: '閉じる' }));
    expect(onReturnToList).toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
  });

  it('「前のページに戻る」ボタンで onClose が呼ばれる', () => {
    const onClose = vi.fn();
    render(
      <ViewerCompletionOverlay
        open={true}
        content={CONTENT}
        onClose={onClose}
        onReturnToList={vi.fn()}
        onNavigate={mockNavigate}
        lists={[LIST_SERIES]}
      />
    );
    fireEvent.click(screen.getByRole('button', { name: '前のページに戻る' }));
    expect(onClose).toHaveBeenCalled();
  });

  it('wheel up（deltaY<0）で onClose が呼ばれる', () => {
    const onClose = vi.fn();
    const { container } = render(
      <ViewerCompletionOverlay
        open={true}
        content={CONTENT}
        onClose={onClose}
        onReturnToList={vi.fn()}
        onNavigate={mockNavigate}
        lists={[]}
      />
    );
    fireEvent.wheel(container.firstChild as HTMLElement, { deltaY: -100 });
    expect(onClose).toHaveBeenCalled();
  });

  it('画像系カードをクリックすると /view に replace 遷移', () => {
    render(
      <ViewerCompletionOverlay
        open={true}
        content={CONTENT}
        onClose={vi.fn()}
        onReturnToList={vi.fn()}
        onNavigate={mockNavigate}
        lists={[LIST_SERIES]} // manga → isViewerSupported
      />
    );
    fireEvent.click(screen.getByText('2巻'));
    expect(mockNavigate).toHaveBeenCalledWith(buildViewerUrl(2), { replace: true });
  });

  it('ビューアー非対応カードをクリックすると詳細ページに遷移', () => {
    render(
      <ViewerCompletionOverlay
        open={true}
        content={CONTENT}
        onClose={vi.fn()}
        onReturnToList={vi.fn()}
        onNavigate={mockNavigate}
        lists={[LIST_CREATOR]} // game → not isViewerSupported
      />
    );
    fireEvent.click(screen.getByText('別作品A'));
    expect(mockNavigate).toHaveBeenCalledWith('/contents/10', { replace: false });
  });

  describe('ViewerCompletionOverlay 取得中の扱い', () => {
    const renderOverlay = (content = CONTENT) =>
      render(
        <ViewerCompletionOverlay
          open={true}
          content={content}
          onClose={vi.fn()}
          onReturnToList={vi.fn()}
          onNavigate={mockNavigate}
        />
      );
    const resolved = (lists: CompletionListResolved[]) => Promise.resolve({ lists });

    beforeEach(() => {
      vi.restoreAllMocks();
    });

    it('取得中は空状態を出さず、要約の「閉じる」は出る', () => {
      vi.spyOn(api, 'getCompletionLists').mockReturnValue(new Promise(() => {}));
      renderOverlay();
      expect(screen.queryByText('おつかれさまでした！')).not.toBeInTheDocument();
      expect(screen.getByRole('button', { name: '閉じる' })).toBeInTheDocument();
    });

    it('解決後にリストが出る', async () => {
      vi.spyOn(api, 'getCompletionLists').mockReturnValue(resolved([LIST_SERIES]));
      renderOverlay();
      expect(await screen.findByText('同じシリーズ')).toBeInTheDocument();
    });

    it('0 件で解決したら空状態', async () => {
      vi.spyOn(api, 'getCompletionLists').mockReturnValue(resolved([]));
      renderOverlay();
      expect(await screen.findByText('おつかれさまでした！')).toBeInTheDocument();
    });

    it('作品が変わったら前の作品のリストを出さない', async () => {
      const spy = vi.spyOn(api, 'getCompletionLists').mockReturnValueOnce(resolved([LIST_SERIES]));
      const { rerender } = renderOverlay();
      await screen.findByText('同じシリーズ');
      spy.mockReturnValue(new Promise(() => {}));
      rerender(
        <ViewerCompletionOverlay
          open={true}
          content={{ ...CONTENT, id: 5 }}
          onClose={vi.fn()}
          onReturnToList={vi.fn()}
          onNavigate={mockNavigate}
        />
      );
      expect(screen.queryByText('同じシリーズ')).not.toBeInTheDocument();
      expect(screen.queryByText('おつかれさまでした！')).not.toBeInTheDocument();
    });
  });

  describe('safe-area インセット', () => {
    it('オーバーレイ root に safe-area padding が四辺すべてに付く', () => {
      const { container } = render(
        <ViewerCompletionOverlay
          open={true}
          content={CONTENT}
          onClose={vi.fn()}
          onReturnToList={vi.fn()}
          onNavigate={mockNavigate}
          lists={[]}
        />
      );
      const root = container.firstChild as HTMLElement;
      expect(root).toHaveClass('pt-[calc(2rem+env(safe-area-inset-top))]');
      expect(root).toHaveClass('pr-[calc(2rem+env(safe-area-inset-right))]');
      expect(root).toHaveClass('pb-[calc(2rem+env(safe-area-inset-bottom))]');
      expect(root).toHaveClass('pl-[calc(2rem+env(safe-area-inset-left))]');
      expect(root).toHaveClass('dark');
      expect(root).toHaveClass('@container');
    });
  });
});

describe('ViewerCompletionOverlay の続きと関連', () => {
  const work = {
    id: 20,
    title: '第二話',
    thumbnailUrl: null,
    contentTypeId: 'novel',
    platformName: 'FANBOX',
    volNumber: null,
    progressPercent: 0,
    isCompleted: false,
    uploadState: null
  };
  const external = { title: '完全版', url: 'https://example.com/a', host: 'example.com' };
  const sequel = { id: 1, role: 'sequel' as const, note: '月額プランで公開', work, external: null };
  const illustration = {
    id: 2,
    role: 'illustration' as const,
    note: null,
    work: { ...work, id: 21, title: '挿絵集', contentTypeId: 'files' },
    external: null
  };
  const full = { id: 3, role: 'full' as const, note: null, work: null, external };

  const renderWith = (
    overrides: Parameters<typeof createMockContentDetail>[0],
    lists: CompletionListResolved[] = []
  ) =>
    render(
      <ViewerCompletionOverlay
        open
        content={createMockContentDetail({ id: 1, contentTypeId: 'manga', ...overrides })}
        onClose={vi.fn()}
        onReturnToList={vi.fn()}
        onNavigate={mockNavigate}
        lists={lists}
      />
    );

  it('読了リストが空でも続きと関連を出し、空状態は出さない', () => {
    renderWith({
      relations: [sequel, illustration],
      nextWork: { source: 'relation', relation: sequel }
    });
    expect(screen.queryByText('おつかれさまでした！')).not.toBeInTheDocument();
    expect(screen.getByText('月額プランで公開')).toBeInTheDocument();
    expect(screen.getByText('1件')).toBeInTheDocument();
    // 続きの枠に出した 1 件は関連の列へ二重に出さない
    expect(screen.getAllByText('第二話')).toHaveLength(1);
    expect(screen.getByText('挿絵')).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: '閉じる' })).toHaveLength(1);
  });

  it('所持の続きは履歴を置き換えてビューアーで開く', () => {
    renderWith({ relations: [sequel], nextWork: { source: 'relation', relation: sequel } });
    fireEvent.click(screen.getByRole('button', { name: '続きを読む' }));
    expect(mockNavigate).toHaveBeenCalledWith('/contents/20/view', { replace: true });
  });

  it('ビューアー非対応の関連は詳細へ送る', () => {
    renderWith({ relations: [illustration] });
    fireEvent.click(screen.getByRole('button', { name: /挿絵集/ }));
    expect(mockNavigate).toHaveBeenCalledWith('/contents/21', { replace: false });
  });

  it('アップロード処理中の続きは詳細へ送る', () => {
    const busy = { ...sequel, work: { ...work, uploadState: 'uploading' as never } };
    renderWith({ relations: [busy], nextWork: { source: 'relation', relation: busy } });
    fireEvent.click(screen.getByRole('button', { name: '詳細を開く' }));
    expect(mockNavigate).toHaveBeenCalledWith('/contents/20', { replace: false });
  });

  it('未所持の続きは別タブでサイトを開く', () => {
    const relation = { ...full, role: 'sequel' as const };
    renderWith({ relations: [relation], nextWork: { source: 'relation', relation } });
    const link = screen.getByRole('link', { name: 'サイトを開く' });
    expect(link).toHaveAttribute('href', external.url);
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', 'noopener noreferrer');
    expect(screen.getByText('未所持')).toBeInTheDocument();
  });

  it('未所持の関連もカードから開ける。http(s) 以外は開けない', () => {
    renderWith({
      relations: [
        full,
        { ...full, id: 4, external: { ...external, title: '危険', url: 'javascript:alert(1)' } }
      ]
    });
    expect(screen.getAllByRole('link')).toHaveLength(1);
    expect(screen.getByText('危険')).toBeInTheDocument();
  });

  it('シリーズの次の巻は見出しと巻数を添え、読了リストはその下に出る', () => {
    renderWith({ nextWork: { source: 'series', work: { ...work, volNumber: 3 } } }, [LIST_CREATOR]);
    expect(screen.getByText('シリーズの次の巻')).toBeInTheDocument();
    expect(screen.getByText(/第3巻/)).toBeInTheDocument();
    expect(screen.getByText('同じ著者')).toBeInTheDocument();
  });
});
