import { describe, it, expect, vi, beforeEach } from 'vitest';
import { useState } from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueuePopover } from './QueuePopover';
import {
  MockAudioProviders,
  createMockAudioQueueValue,
  createMockAudioQueueItem
} from '../../test-utils/mockAudioQueue';
import {
  OverlayPlaybackMockProvider,
  createMockOverlayLayer,
  createMockOverlayPlaybackValue
} from '../../test-utils/mockOverlayPlayback';
import { useIsMobileLayout } from '../../hooks/useIsMobileLayout';
import type { MiniPlayerTab } from './MiniPlayerPanel';
import type { AudioQueueContextValue } from '../../contexts/PersistentAudioContext';

// Router 非依存でナビゲーションだけ検証する（MiniPlayer.test.tsx と同じ形）
const navigateMock = vi.fn();
vi.mock('react-router-dom', () => ({ useNavigate: () => navigateMock }));
vi.mock('../../hooks/useIsMobileLayout', () => ({ useIsMobileLayout: vi.fn(() => false) }));

beforeEach(() => {
  vi.mocked(useIsMobileLayout).mockReturnValue(false);
});

type PopoverProps = Parameters<typeof QueuePopover>[0];
type BaseProps = Omit<PopoverProps, 'open' | 'onOpenChange' | 'tab' | 'onTabChange'>;

/** MiniPlayer が持つ開閉・タブの状態を肩代わりする */
function Harness({ initialTab = 'queue', ...rest }: BaseProps & { initialTab?: MiniPlayerTab }) {
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<MiniPlayerTab>(initialTab);
  return (
    <QueuePopover {...rest} open={open} onOpenChange={setOpen} tab={tab} onTabChange={setTab} />
  );
}

function renderPopover(
  over: Partial<BaseProps & { initialTab: MiniPlayerTab }> = {},
  queue?: AudioQueueContextValue,
  layerCount = 0
) {
  const props = {
    variant: 'floating' as const,
    mode: 'audio' as const,
    title: '朝のテーマ',
    subtitle: '佐藤ひとし',
    thumbnailUrl: '/thumb/7.jpg',
    viewerUrl: '/contents/7/view?file=0',
    ...over
  };
  const layers = Array.from({ length: layerCount }, (_, i) =>
    createMockOverlayLayer({ id: `a:${i + 1}:0`, contentId: i + 1, title: `層${i + 1}` })
  );
  return render(
    <OverlayPlaybackMockProvider value={createMockOverlayPlaybackValue({ layers })}>
      <MockAudioProviders queue={queue}>
        <Harness {...props} />
      </MockAudioProviders>
    </OverlayPlaybackMockProvider>
  );
}

describe('QueuePopover', () => {
  it('floating: 「再生キューを開く」クリックで一覧が Portal を使わずに開く', () => {
    const queue = createMockAudioQueueValue({
      queue: [createMockAudioQueueItem(7, 0), createMockAudioQueueItem(7, 1)],
      currentIndex: 0
    });
    const { container } = renderPopover({ variant: 'floating' }, queue);
    fireEvent.click(screen.getByRole('button', { name: '再生キューを開く' }));
    // Portal なら document.body 直下に出るが、container（自コンポーネントの配下）から見つかる
    expect(container.querySelector('[data-testid="mini-queue-list"]')).toBeInTheDocument();
    expect(screen.getByTestId('vs-backdrop')).toBeInTheDocument();
  });

  it('header: クリックで Radix の Popover が開いて一覧が出る', async () => {
    const user = userEvent.setup();
    const queue = createMockAudioQueueValue({
      queue: [createMockAudioQueueItem(7, 0), createMockAudioQueueItem(7, 1)],
      currentIndex: 0
    });
    renderPopover({ variant: 'header' }, queue);
    await user.click(screen.getByRole('button', { name: '再生キューを開く' }));
    // Radix Popover は Portal で document.body 直下に出るため screen 側で探す
    expect(await screen.findByTestId('mini-queue-list')).toBeInTheDocument();
  });

  it('空キュー: aria-label が「ビューアーを開く」になり、クリックで navigate する（一覧は出ない）', () => {
    navigateMock.mockClear();
    renderPopover(
      { viewerUrl: '/contents/7/view?file=0' },
      createMockAudioQueueValue({ queue: [] })
    );
    const button = screen.getByRole('button', { name: 'ビューアーを開く' });
    fireEvent.click(button);
    expect(navigateMock).toHaveBeenCalledWith('/contents/7/view?file=0');
    expect(screen.queryByTestId('mini-queue-list')).toBeNull();
  });

  it('Provider 外でも throw せず空キューと同じ振る舞いになる', () => {
    navigateMock.mockClear();
    expect(() =>
      render(
        <QueuePopover
          variant='floating'
          mode='audio'
          title='t'
          subtitle={null}
          thumbnailUrl={null}
          viewerUrl='/v'
          open={false}
          onOpenChange={vi.fn()}
          tab='queue'
          onTabChange={vi.fn()}
        />
      )
    ).not.toThrow();
    fireEvent.click(screen.getByRole('button', { name: 'ビューアーを開く' }));
    expect(navigateMock).toHaveBeenCalledWith('/v');
  });

  it('行クリックで playAt(index) が呼ばれ、一覧は開いたままになる', () => {
    const queue = createMockAudioQueueValue({
      queue: [createMockAudioQueueItem(7, 0), createMockAudioQueueItem(7, 1)],
      currentIndex: 0
    });
    renderPopover({ variant: 'floating' }, queue);
    fireEvent.click(screen.getByRole('button', { name: '再生キューを開く' }));
    fireEvent.click(screen.getAllByTestId('mini-queue-row-play')[1]);
    expect(queue.playAt).toHaveBeenCalledWith(1);
    expect(screen.getByTestId('mini-queue-list')).toBeInTheDocument();
  });

  it('「音楽ビューアーを開く」で navigate が呼ばれ、一覧が閉じる', () => {
    navigateMock.mockClear();
    const queue = createMockAudioQueueValue({
      queue: [createMockAudioQueueItem(7, 0)],
      currentIndex: 0
    });
    renderPopover({ variant: 'floating', viewerUrl: '/contents/7/view?file=0' }, queue);
    fireEvent.click(screen.getByRole('button', { name: '再生キューを開く' }));
    fireEvent.click(screen.getByText('音楽ビューアーを開く'));
    expect(navigateMock).toHaveBeenCalledWith('/contents/7/view?file=0');
    expect(screen.queryByTestId('mini-queue-list')).toBeNull();
  });

  it("mode='video' では「動画ビューアーを開く」を出す", () => {
    const queue = createMockAudioQueueValue({
      queue: [createMockAudioQueueItem(7, 0, { kind: 'video' })],
      currentIndex: 0
    });
    renderPopover({ variant: 'floating', mode: 'video' }, queue);
    fireEvent.click(screen.getByRole('button', { name: '再生キューを開く' }));
    expect(screen.getByText('動画ビューアーを開く')).toBeInTheDocument();
  });

  it('memo で包まれている（親の高頻度再レンダーを止める契約）', () => {
    expect((QueuePopover as { $$typeof?: symbol }).$$typeof).toBe(Symbol.for('react.memo'));
  });

  it('サムネ無しでは種別プレースホルダーを表示する', () => {
    renderPopover(
      { thumbnailUrl: null },
      createMockAudioQueueValue({ queue: [createMockAudioQueueItem(7, 0, { thumbnailUrl: null })] })
    );
    expect(screen.getByRole('img', { name: '音声' })).toBeInTheDocument();
  });

  it('親から open=true を受けると開いた状態で描く（開閉は親が持つ）', () => {
    const queue = createMockAudioQueueValue({ queue: [createMockAudioQueueItem(7, 0)] });
    render(
      <MockAudioProviders queue={queue}>
        <QueuePopover
          variant='floating'
          mode='audio'
          title='t'
          subtitle={null}
          thumbnailUrl={null}
          viewerUrl='/v'
          open
          onOpenChange={vi.fn()}
          tab='queue'
          onTabChange={vi.fn()}
        />
      </MockAudioProviders>
    );
    expect(screen.getByTestId('mini-queue-list')).toBeInTheDocument();
  });

  it('header: タブ「キュー」「重ねている再生」が出て、切り替えられる', async () => {
    const user = userEvent.setup();
    const queue = createMockAudioQueueValue({ queue: [createMockAudioQueueItem(7, 0)] });
    renderPopover({ variant: 'header' }, queue, 2);
    await user.click(screen.getByRole('button', { name: '再生キューを開く' }));
    expect(await screen.findByTestId('mini-queue-list')).toBeInTheDocument();
    await user.click(screen.getByRole('tab', { name: /重ねている再生/ }));
    expect(screen.queryByTestId('mini-queue-list')).toBeNull();
    expect(screen.getAllByTestId('overlay-layer-row')).toHaveLength(2);
  });

  it('header: キューが空でも層があればパネルが開く（重ねタブだけ）', async () => {
    const user = userEvent.setup();
    renderPopover({ variant: 'header' }, createMockAudioQueueValue({ queue: [] }), 1);
    await user.click(screen.getByRole('button', { name: '再生キューを開く' }));
    expect(await screen.findByTestId('overlay-layer-row')).toBeInTheDocument();
    expect(screen.queryByRole('tab', { name: /^キュー/ })).toBeNull();
  });

  it('floating: キューが空でも層があれば重ねタブだけでパネルが開く（Portal なし）', () => {
    const { container } = renderPopover(
      { variant: 'floating' },
      createMockAudioQueueValue({ queue: [] }),
      1
    );
    fireEvent.click(screen.getByRole('button', { name: '再生キューを開く' }));
    expect(container.querySelector('[data-testid="overlay-layer-row"]')).toBeInTheDocument();
    expect(screen.queryByRole('tab', { name: /^キュー/ })).toBeNull();
  });

  it('floating: 層があればタブが出て、サムネから開くとキュータブ', () => {
    const queue = createMockAudioQueueValue({ queue: [createMockAudioQueueItem(7, 0)] });
    renderPopover({ variant: 'floating' }, queue, 2);
    fireEvent.click(screen.getByRole('button', { name: '再生キューを開く' }));
    expect(screen.getByTestId('mini-queue-list')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('tab', { name: /重ねている再生/ }));
    expect(screen.getAllByTestId('overlay-layer-row')).toHaveLength(2);
  });

  it('floating: 層が無ければ従来どおりタブなしでキューだけ（幅 w-80）', () => {
    const queue = createMockAudioQueueValue({ queue: [createMockAudioQueueItem(7, 0)] });
    const { container } = renderPopover({ variant: 'floating' }, queue, 0);
    fireEvent.click(screen.getByRole('button', { name: '再生キューを開く' }));
    expect(screen.queryByRole('tab')).toBeNull();
    expect(container.querySelector('.w-80')).toBeInTheDocument();
  });

  it('floating + compact: 重ねタブは詰めた行・一括操作はタブの右端・幅 580px（w-145）', () => {
    const queue = createMockAudioQueueValue({ queue: [createMockAudioQueueItem(7, 0)] });
    const { container } = renderPopover({ variant: 'floating', compact: true }, queue, 3);
    fireEvent.click(screen.getByRole('button', { name: '再生キューを開く' }));
    fireEvent.click(screen.getByRole('tab', { name: /重ねている再生/ }));
    const rows = screen.getAllByTestId('overlay-layer-row');
    expect(rows).toHaveLength(3);
    expect(rows[0]).toHaveClass('h-11');
    expect(screen.queryByTestId('overlay-stage')).toBeNull();
    const tablist = screen.getByRole('tablist');
    expect(tablist).toContainElement(screen.getByRole('button', { name: '全体を再開' }));
    expect(tablist).toContainElement(screen.getByRole('button', { name: 'すべて停止' }));
    expect(container.querySelector('.w-145')).toBeInTheDocument();
  });

  it('SP（header）: Popover ではなく BottomSheet で同じパネルを出す', async () => {
    vi.mocked(useIsMobileLayout).mockReturnValue(true);
    const user = userEvent.setup();
    const queue = createMockAudioQueueValue({ queue: [createMockAudioQueueItem(7, 0)] });
    renderPopover({ variant: 'header' }, queue, 1);
    await user.click(screen.getByRole('button', { name: '再生キューを開く' }));
    expect(await screen.findByTestId('bottom-sheet-overlay')).toBeInTheDocument();
    expect(screen.getByTestId('mini-queue-list')).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /重ねている再生/ })).toBeInTheDocument();
  });
});
