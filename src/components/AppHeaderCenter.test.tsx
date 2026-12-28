import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { AppHeaderCenter } from './AppHeaderCenter';
import {
  MockAudioProviders,
  createMockAudioQueueValue,
  createMockAudioQueueItem
} from '../test-utils/mockAudioQueue';
import {
  MockPersistentVideoProvider,
  createMockPersistentVideoValue,
  createMockVideoSession,
  createMockPip
} from '../test-utils/mockPersistentVideo';
import type { AudioQueueContextValue } from '../contexts/PersistentAudioContext';
import type { PersistentVideoContextValue } from '../contexts/PersistentVideoContext';
import { useAuth } from '../contexts/AuthContext';
import type { AuthContextValue } from '../contexts/AuthContext';
import { api } from '../services/api';
import { resetCustomViewsForTest } from '../utils/customViewsStore';
import { resetContentsViewStoreForTest } from '../utils/contentsViewStore';
import { resetFilterTagDataForTest } from '../hooks/useFilterTagData';

// パンくず行（ContentsLocationBar）が読む外部依存だけモックする
vi.mock('../contexts/AuthContext');
vi.mock('../services/api', () => ({
  api: {
    getAllTags: vi.fn().mockResolvedValue([]),
    getTagCategories: vi.fn().mockResolvedValue([]),
    getTagSuggestions: vi.fn().mockResolvedValue([]),
    getCustomViews: vi.fn().mockResolvedValue([]),
    updateCustomViews: vi.fn().mockImplementation((views) => Promise.resolve(views))
  }
}));

beforeEach(() => {
  localStorage.clear();
  resetCustomViewsForTest();
  resetContentsViewStoreForTest();
  resetFilterTagDataForTest();
  vi.mocked(api.getCustomViews).mockResolvedValue([]);
  vi.mocked(useAuth).mockReturnValue({ isAdmin: true } as AuthContextValue);
});

// 検索欄本体（router / masterData 依存）はスタブ化し、切替ロジックのみ検証する
vi.mock('./contents/ContentsPageHeader', () => ({
  ContentsPageHeader: () => <div data-testid='contents-search' />
}));

const selectionCtx = {
  selectionMode: false,
  selectedCount: 0,
  clearSelection: vi.fn(),
  triggerBatch: vi.fn()
};
vi.mock('../contexts/ContentSelectionContext', () => ({
  useContentSelectionCtx: () => selectionCtx
}));

function renderCenter(
  queue?: AudioQueueContextValue,
  video?: PersistentVideoContextValue,
  { allowLocation = false, url = '/contents' }: { allowLocation?: boolean; url?: string } = {}
) {
  const tree = () => (
    <MemoryRouter initialEntries={[url]}>
      <MockPersistentVideoProvider value={video}>
        <MockAudioProviders queue={queue}>
          <AppHeaderCenter allowLocation={allowLocation} />
        </MockAudioProviders>
      </MockPersistentVideoProvider>
    </MemoryRouter>
  );
  const view = render(tree());
  return { rerender: () => view.rerender(tree()) };
}

function swipeLeft(target: Element) {
  const ev = (type: string, x: number) =>
    fireEvent(
      target,
      new PointerEvent(type, {
        bubbles: true,
        pointerId: 1,
        pointerType: 'touch',
        clientX: x,
        clientY: 300
      })
    );
  ev('pointerdown', 300);
  ev('pointermove', 200);
  ev('pointerup', 100);
}

const activeQueue = () =>
  createMockAudioQueueValue({ queue: [createMockAudioQueueItem(7, 0)], currentIndex: 0 });

const activePipVideo = () =>
  createMockPersistentVideoValue({
    session: createMockVideoSession(),
    pip: createMockPip({ active: true })
  });

describe('AppHeaderCenter', () => {
  it('ミニプレイヤー非アクティブ時は検索欄のみで切替ボタンを出さない', () => {
    renderCenter();
    expect(screen.getByTestId('contents-search')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'ミニプレイヤーを表示' })).toBeNull();
  });

  it('音声再生中は初期表示がミニプレイヤーで、切替ボタンで検索欄に戻せる', () => {
    renderCenter(activeQueue());
    expect(screen.getByTestId('mini-player')).toBeInTheDocument();
    expect(screen.queryByTestId('contents-search')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: '検索を表示' }));
    expect(screen.getByTestId('contents-search')).toBeInTheDocument();
    expect(screen.queryByTestId('mini-player')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'ミニプレイヤーを表示' }));
    expect(screen.getByTestId('mini-player')).toBeInTheDocument();
    expect(screen.queryByTestId('contents-search')).toBeNull();
  });

  it('動画PiPのみアクティブ時は初期表示が検索欄で、切替ボタンでミニプレイヤーに切り替えられる', () => {
    renderCenter(undefined, activePipVideo());
    expect(screen.getByTestId('contents-search')).toBeInTheDocument();
    expect(screen.queryByTestId('mini-player')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'ミニプレイヤーを表示' }));
    expect(screen.getByTestId('mini-player')).toBeInTheDocument();
    expect(screen.queryByTestId('contents-search')).toBeNull();
  });

  /**
   * PiP なら別窓に停止・シークが出ているので検索欄を優先してよい。
   * 「音声のみ」モードにはその窓が無く、停止手段がミニプレイヤーにしかない。
   */
  it('音声のみモード（PiP 無しのキュー駆動動画）は初期表示がミニプレイヤー', () => {
    const video = createMockPersistentVideoValue({
      session: createMockVideoSession({ queueDriven: true })
    });
    const queue = createMockAudioQueueValue({
      queue: [createMockAudioQueueItem(5, 0, { kind: 'video' })],
      currentIndex: 0
    });
    renderCenter(queue, video);
    expect(screen.getByTestId('mini-player')).toBeInTheDocument();
    expect(screen.queryByTestId('contents-search')).toBeNull();
  });

  it('切替ボタンはミニプレイヤー・検索欄より DOM 上で後ろ（右）に 1 つだけ描画される', () => {
    renderCenter(activeQueue());
    const toggle = screen.getByRole('button', { name: '検索を表示' });
    expect(screen.getAllByRole('button', { name: /を表示$/ })).toHaveLength(1);
    expect(
      screen.getByTestId('mini-player').compareDocumentPosition(toggle) &
        Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy();

    fireEvent.click(toggle);
    const next = screen.getByRole('button', { name: 'ミニプレイヤーを表示' });
    expect(
      screen.getByTestId('contents-search').compareDocumentPosition(next) &
        Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy();
  });

  it('音声再生中はサムネ/曲名から再生キューを開ける（ヘッダーは Popover）', async () => {
    const user = userEvent.setup();
    renderCenter(activeQueue());
    await user.click(screen.getByRole('button', { name: '再生キューを開く' }));
    expect(await screen.findByTestId('mini-queue-list')).toBeInTheDocument();
  });

  it('選択モード中は切替ボタンを出さない', () => {
    selectionCtx.selectionMode = true;
    try {
      renderCenter(activeQueue());
      expect(screen.queryByRole('button', { name: 'ミニプレイヤーを表示' })).toBeNull();
      expect(screen.queryByRole('button', { name: '検索を表示' })).toBeNull();
    } finally {
      selectionCtx.selectionMode = false;
    }
  });

  describe('SP（allowLocation）', () => {
    const sp = { allowLocation: true };

    it('非再生: 検索欄 → 現在地 → 検索欄と切り替えられる', async () => {
      renderCenter(undefined, undefined, sp);
      expect(screen.getByTestId('contents-search')).toBeInTheDocument();

      fireEvent.click(screen.getByRole('button', { name: '現在地を表示' }));
      expect(screen.queryByTestId('contents-search')).toBeNull();
      expect(await screen.findByRole('button', { name: /すべての作品/ })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /表示・絞り込み/ })).toBeInTheDocument();

      fireEvent.click(screen.getByRole('button', { name: '検索を表示' }));
      expect(screen.getByTestId('contents-search')).toBeInTheDocument();
    });

    it('音声再生中は既定ミニ + ボタン 1 つ（順に回る）、ミニ中は絞り込みボタンを出さない', async () => {
      renderCenter(activeQueue(), undefined, sp);
      expect(screen.getByTestId('mini-player')).toBeInTheDocument();
      expect(screen.getAllByRole('button', { name: /を表示$/ })).toHaveLength(1);
      expect(screen.getByRole('button', { name: '検索を表示' })).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /表示・絞り込み/ })).toBeNull();

      fireEvent.click(screen.getByRole('button', { name: '検索を表示' }));
      expect(screen.getByTestId('contents-search')).toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: '現在地を表示' }));
      expect(await screen.findByRole('button', { name: /すべての作品/ })).toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: 'ミニプレイヤーを表示' }));
      expect(screen.getByTestId('mini-player')).toBeInTheDocument();
    });

    it('検索語 q があるとき、パンくず表示では点が付き、検索欄を出している間は付かない', async () => {
      renderCenter(undefined, undefined, { ...sp, url: '/contents?q=abc' });
      expect(screen.queryByTestId('entry-dot')).toBeNull();
      fireEvent.click(screen.getByRole('button', { name: '現在地を表示' }));
      expect(
        await screen.findByRole('button', { name: '検索を表示（検索語あり）' })
      ).toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: '検索を表示（検索語あり）' }));
      expect(screen.queryByTestId('entry-dot')).toBeNull();
    });

    it('検索語 q があってミニ表示のときも点が付く', () => {
      renderCenter(activeQueue(), undefined, { ...sp, url: '/contents?q=abc' });
      expect(screen.getByRole('button', { name: '検索を表示（検索語あり）' })).toBeInTheDocument();
    });

    it('選択モード中は入口を出さず、解除すると直前の表示（パンくず）へ戻る', async () => {
      const { rerender } = renderCenter(undefined, undefined, sp);
      fireEvent.click(screen.getByRole('button', { name: '現在地を表示' }));
      await screen.findByRole('button', { name: /すべての作品/ });

      selectionCtx.selectionMode = true;
      try {
        rerender();
        expect(screen.queryByRole('button', { name: '検索を表示' })).toBeNull();
        expect(screen.queryByRole('button', { name: '現在地を表示' })).toBeNull();
      } finally {
        selectionCtx.selectionMode = false;
      }
      rerender();
      expect(await screen.findByRole('button', { name: /すべての作品/ })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: '検索を表示' })).toBeInTheDocument();
    });

    it('PC（allowLocation なし）では現在地へ回らない（非再生ならボタン自体が無い）', () => {
      renderCenter(undefined, undefined, { allowLocation: false });
      expect(screen.queryByRole('button', { name: '現在地を表示' })).toBeNull();
      expect(screen.queryByRole('button', { name: /を表示$/ })).toBeNull();
    });
  });

  describe('スライドのアニメーション', () => {
    const sp = { allowLocation: true };
    const slideOf = (testId: string) => screen.getByTestId(testId).closest('[data-header-slide]')!;

    it('最初の描画ではアニメしない。ボタン・ホイール下は右から入る', () => {
      renderCenter(undefined, undefined, sp);
      expect(slideOf('contents-search').className).not.toContain('animate-in');
      fireEvent.click(screen.getByRole('button', { name: '現在地を表示' }));
      const area = document.querySelector('[data-header-slide]')!;
      expect(area.className).toContain('slide-in-from-right-');
    });

    it('ホイール上・右スワイプは左から入る', () => {
      renderCenter(undefined, undefined, sp);
      const root = slideOf('contents-search').parentElement!;
      fireEvent.wheel(root, { deltaY: -40 });
      expect(document.querySelector('[data-header-slide]')!.className).toContain(
        'slide-in-from-left-'
      );
    });
  });

  it('PC 幅（allowLocation=false）ではホイール下で下から入る', () => {
    renderCenter(activeQueue(), undefined, { allowLocation: false });
    const root = screen.getByTestId('mini-player').closest('[data-header-slide]')!.parentElement!;
    fireEvent.wheel(root, { deltaY: 40 });
    const cls = document.querySelector('[data-header-slide]')!.className;
    expect(cls).toContain('slide-in-from-bottom-');
    expect(cls).not.toContain('slide-in-from-right-');
  });

  describe('スワイプ / ホイール', () => {
    const sp = { allowLocation: true };

    it('ホイール下で次（検索 → 現在地）・上で前へ回る', async () => {
      renderCenter(undefined, undefined, sp);
      const area = screen.getByTestId('contents-search').parentElement!.parentElement!;
      fireEvent.wheel(area, { deltaY: 40 });
      expect(await screen.findByRole('button', { name: /すべての作品/ })).toBeInTheDocument();
      expect(screen.queryByTestId('contents-search')).toBeNull();
    });

    it('PC でミニが出せない時（切り替え先なし）はホイールを preventDefault しない', () => {
      renderCenter(undefined, undefined, { allowLocation: false });
      const area = screen.getByTestId('contents-search').parentElement!.parentElement!;
      expect(fireEvent.wheel(area, { deltaY: 40 })).toBe(true);
    });

    it('左スワイプで次へ回り、直後の click は捨てる', () => {
      renderCenter(activeQueue(), undefined, sp);
      const area = screen.getByTestId('mini-player').parentElement!.parentElement!.parentElement!;
      swipeLeft(area);
      expect(screen.getByTestId('contents-search')).toBeInTheDocument();
      const onClick = vi.fn();
      area.addEventListener('click', onClick);
      fireEvent.click(screen.getByTestId('contents-search'));
      expect(onClick).not.toHaveBeenCalled();
    });

    it('選択モード中はスワイプ・ホイールで切り替えない', () => {
      selectionCtx.selectionMode = true;
      try {
        renderCenter(activeQueue(), undefined, sp);
        const area = screen.getByTestId('contents-search').parentElement!;
        expect(fireEvent.wheel(area, { deltaY: 40 })).toBe(true);
        swipeLeft(area);
        expect(screen.getByTestId('contents-search')).toBeInTheDocument();
      } finally {
        selectionCtx.selectionMode = false;
      }
    });
  });
});
