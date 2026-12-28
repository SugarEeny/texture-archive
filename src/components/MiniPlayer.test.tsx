import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { MiniPlayer } from './MiniPlayer';
import {
  MockAudioProviders,
  createMockAudioQueueValue,
  createMockAudioPlayerValue,
  createMockAudioQueueItem,
  createMockController
} from '../test-utils/mockAudioQueue';
import {
  MockPersistentVideoProvider,
  createMockPersistentVideoValue,
  createMockVideoSession,
  createMockPip
} from '../test-utils/mockPersistentVideo';
import {
  OverlayPlaybackMockProvider,
  createMockOverlayLayer,
  createMockOverlayPlaybackValue
} from '../test-utils/mockOverlayPlayback';
import type { AudioQueueContextValue } from '../contexts/PersistentAudioContext';
import type { PersistentVideoContextValue } from '../contexts/PersistentVideoContext';

// Router 非依存でナビゲーションだけ検証する
const navigateMock = vi.fn();
vi.mock('react-router-dom', () => ({ useNavigate: () => navigateMock }));

function renderMini(opts: {
  queue?: AudioQueueContextValue;
  video?: PersistentVideoContextValue;
  player?: ReturnType<typeof createMockAudioPlayerValue>;
  variant?: 'floating' | 'header';
  compact?: boolean;
  layerCount?: number;
}) {
  const layers = Array.from({ length: opts.layerCount ?? 0 }, (_, i) =>
    createMockOverlayLayer({ id: `a:${i + 1}:0`, contentId: i + 1 })
  );
  const wrap = (children: ReactNode) => (
    <OverlayPlaybackMockProvider value={createMockOverlayPlaybackValue({ layers })}>
      <MockPersistentVideoProvider value={opts.video ?? createMockPersistentVideoValue()}>
        <MockAudioProviders queue={opts.queue} player={opts.player}>
          {children}
        </MockAudioProviders>
      </MockPersistentVideoProvider>
    </OverlayPlaybackMockProvider>
  );
  return render(wrap(<MiniPlayer variant={opts.variant ?? 'floating'} compact={opts.compact} />));
}

describe('MiniPlayer', () => {
  it('音声キューも動画 PiP も無いときは何も描画しない', () => {
    renderMini({});
    expect(screen.queryByTestId('mini-player')).toBeNull();
  });

  it('Provider 外では throw せず何も描画しない', () => {
    expect(() => render(<MiniPlayer variant='floating' />)).not.toThrow();
    expect(screen.queryByTestId('mini-player')).toBeNull();
  });

  it('音声再生中: トラック名とコントロールを表示し、次へ/前へがキュー操作に繋がる', () => {
    const queue = createMockAudioQueueValue({
      queue: [createMockAudioQueueItem(7, 0), createMockAudioQueueItem(7, 1)],
      currentIndex: 1
    });
    renderMini({ queue });
    // メタデータが無いので拡張子を除いたファイル名へフォールバックする
    expect(screen.getByText('7-1')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '前へ' }));
    expect(queue.prev).toHaveBeenCalled();
    expect(screen.getByRole('button', { name: '次へ' })).toBeDisabled();
  });

  it('音声再生中: メタデータの曲名とアーティストを表示する', () => {
    const queue = createMockAudioQueueValue({
      queue: [
        createMockAudioQueueItem(7, 0, {
          fileName: '01_track.mp3',
          trackTitle: '朝のテーマ',
          trackArtist: '佐藤ひとし'
        })
      ],
      currentIndex: 0
    });
    renderMini({ queue });
    expect(screen.getByText('朝のテーマ')).toBeInTheDocument();
    expect(screen.getByText('佐藤ひとし')).toBeInTheDocument();
  });

  it('動画にはアーティスト行を出さない', () => {
    const video = createMockPersistentVideoValue({
      session: createMockVideoSession({ title: '第1話' }),
      pip: createMockPip({ active: true })
    });
    renderMini({ video });
    expect(screen.getByText('第1話')).toBeInTheDocument();
    expect(screen.queryByTestId('mini-player-subtitle')).toBeNull();
  });

  it('音声再生中に thumbnailUrl が無い場合は音声の種別プレースホルダーを表示する', () => {
    const queue = createMockAudioQueueValue({
      queue: [createMockAudioQueueItem(7, 0, { thumbnailUrl: null })],
      currentIndex: 0
    });
    renderMini({ queue });
    expect(screen.getByRole('img', { name: '音声' })).toBeInTheDocument();
  });

  it('動画 PiP 中に thumbnailUrl が無い場合は動画の種別プレースホルダーを表示する', () => {
    const video = createMockPersistentVideoValue({
      session: createMockVideoSession({ thumbnailUrl: null }),
      pip: createMockPip({ active: true })
    });
    renderMini({ video });
    expect(screen.getByRole('img', { name: '動画' })).toBeInTheDocument();
  });

  it('音声の「再生を終了」で pause + clearQueue が呼ばれる', () => {
    const queue = createMockAudioQueueValue({ queue: [createMockAudioQueueItem(7, 0)] });
    const audio = document.createElement('audio');
    audio.pause = vi.fn();
    const player = createMockAudioPlayerValue({ audioRef: { current: audio } });
    renderMini({ queue, player });
    fireEvent.click(screen.getByRole('button', { name: '再生を終了' }));
    expect(audio.pause).toHaveBeenCalled();
    expect(queue.clearQueue).toHaveBeenCalled();
  });

  it('動画は PiP 有効時のみ表示され、次へで次ファイルの openSession が呼ばれる', () => {
    const session = createMockVideoSession({ fileCount: 3, fileIndex: 1 });
    const inactive = createMockPersistentVideoValue({ session });
    const { unmount } = renderMini({ video: inactive });
    expect(screen.queryByTestId('mini-player')).toBeNull();
    unmount();

    const video = createMockPersistentVideoValue({ session, pip: createMockPip({ active: true }) });
    renderMini({ video });
    expect(screen.getByText('動画作品')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '次へ' }));
    expect(video.openSession).toHaveBeenCalledWith(
      expect.objectContaining({ fileIndex: 2, skipResume: false })
    );
  });

  it('動画の「再生を終了」で pip.exit + closeSession が呼ばれる', () => {
    const video = createMockPersistentVideoValue({
      session: createMockVideoSession(),
      pip: createMockPip({ active: true })
    });
    renderMini({ video });
    fireEvent.click(screen.getByRole('button', { name: '再生を終了' }));
    expect(video.pip.exit).toHaveBeenCalled();
    expect(video.closeSession).toHaveBeenCalled();
  });

  it('キューがあるときはサムネ/曲名で再生キューが開き、「音楽ビューアーを開く」で再生中トラックのビューアーへ遷移する', () => {
    navigateMock.mockClear();
    const queue = createMockAudioQueueValue({
      queue: [createMockAudioQueueItem(7, 0), createMockAudioQueueItem(7, 1)],
      currentIndex: 1
    });
    renderMini({ queue });
    fireEvent.click(screen.getByRole('button', { name: '再生キューを開く' }));
    fireEvent.click(screen.getByText('音楽ビューアーを開く'));
    expect(navigateMock).toHaveBeenCalledWith('/contents/7/view?file=1');
  });

  it('キューの無い動画 PiP ではサムネ/タイトルのクリックで直接ビューアーへ遷移する', () => {
    navigateMock.mockClear();
    const video = createMockPersistentVideoValue({
      session: createMockVideoSession({ fileIndex: 2 }),
      pip: createMockPip({ active: true })
    });
    renderMini({ video });
    fireEvent.click(screen.getByRole('button', { name: 'ビューアーを開く' }));
    expect(navigateMock).toHaveBeenCalledWith('/contents/9/view?file=2');
  });

  it('variant=floating では Portal を使わずパネル内に一覧が開く（vs-backdrop が出る）', () => {
    const queue = createMockAudioQueueValue({
      queue: [createMockAudioQueueItem(7, 0)],
      currentIndex: 0
    });
    renderMini({ queue, variant: 'floating' });
    fireEvent.click(screen.getByRole('button', { name: '再生キューを開く' }));
    expect(screen.getByTestId('vs-backdrop')).toBeInTheDocument();
  });

  it('variant=header では Radix Popover で一覧が開く（vs-backdrop は無い）', async () => {
    const user = userEvent.setup();
    const queue = createMockAudioQueueValue({
      queue: [createMockAudioQueueItem(7, 0)],
      currentIndex: 0
    });
    renderMini({ queue, variant: 'header' });
    await user.click(screen.getByRole('button', { name: '再生キューを開く' }));
    expect(await screen.findByTestId('mini-queue-list')).toBeInTheDocument();
    expect(screen.queryByTestId('vs-backdrop')).toBeNull();
  });

  it('compact が一覧の高さ上限（max-h-[168px]）へ届く', () => {
    const queue = createMockAudioQueueValue({
      queue: [createMockAudioQueueItem(7, 0)],
      currentIndex: 0
    });
    renderMini({ queue, variant: 'floating', compact: true });
    fireEvent.click(screen.getByRole('button', { name: '再生キューを開く' }));
    expect(screen.getByTestId('mini-queue-list')).toHaveClass('max-h-[168px]');
  });

  it('シークバーの操作で seek が呼ばれる', () => {
    const queue = createMockAudioQueueValue({ queue: [createMockAudioQueueItem(7, 0)] });
    const player = createMockAudioPlayerValue({
      c: createMockController({ currentTime: 10, duration: 100 })
    });
    renderMini({ queue, player });
    fireEvent.keyDown(screen.getByRole('slider'), { key: 'ArrowRight' });
    expect(player.c.seek).toHaveBeenCalled();
  });

  it('シークバーにホバー時に指カーソルになるクラスを付与する', () => {
    const queue = createMockAudioQueueValue({ queue: [createMockAudioQueueItem(7, 0)] });
    renderMini({ queue });
    expect(document.querySelector('[data-slot=slider]')).toHaveClass('cursor-pointer');
  });

  it('シークバーは見た目を変えずにクリック判定だけ広げる（padding + 相殺マージン）', () => {
    const queue = createMockAudioQueueValue({ queue: [createMockAudioQueueItem(7, 0)] });
    renderMini({ queue });
    // padding だけだとヘッダー行の高さが伸びるため、負マージンと対で入っていることを保証する
    expect(document.querySelector('[data-slot=slider]')).toHaveClass('py-2', '-my-2');
  });

  it('キーボードシーク後も位置表示が凍結しない（scrub 固着の回帰テスト）', () => {
    // Radix はキーボード操作時 commit → change の順で発火するため scrub が残らないことを確認
    const queue = createMockAudioQueueValue({ queue: [createMockAudioQueueItem(7, 0)] });
    const player = createMockAudioPlayerValue({
      c: createMockController({ currentTime: 58, duration: 60 })
    });
    renderMini({ queue, player });
    const thumb = screen.getByRole('slider');
    fireEvent.keyDown(thumb, { key: 'ArrowRight' });
    // scrub が固着していれば aria-valuenow が 59 のまま残る（currentTime 58 に戻らない）
    expect(thumb).toHaveAttribute('aria-valuenow', '58');
  });

  /**
   * ビューアーを離れても列が続く「音声のみ」モードでは、PiP を条件にすると
   * 停止・曲送りの手段が画面から一切消える。
   */
  it('キューが動画を鳴らしていれば PiP でなくても表示する', () => {
    const video = createMockPersistentVideoValue({
      session: createMockVideoSession({ title: '映画A', queueDriven: true }),
      c: createMockController({ playing: true })
    });
    const queue = createMockAudioQueueValue({
      queue: [
        createMockAudioQueueItem(5, 0, { kind: 'video' }),
        createMockAudioQueueItem(6, 0, { kind: 'video' })
      ],
      currentIndex: 0
    });
    renderMini({ video, queue });
    expect(screen.getByTestId('mini-player')).toBeInTheDocument();
    expect(screen.getByText('映画A')).toBeInTheDocument();
    // 映像が見えていないことを示す
    expect(screen.getByTestId('mini-player-subtitle')).toHaveTextContent('音声のみ');
  });

  it('浮遊パネルでは狭い幅のとき前へ/次へを隠す（重ねのバッジとズームのボタンが重なるため）', () => {
    const queue = createMockAudioQueueValue({
      queue: [createMockAudioQueueItem(7, 0), createMockAudioQueueItem(7, 1)]
    });
    renderMini({ queue, variant: 'floating' });
    expect(screen.getByRole('button', { name: '前へ' })).toHaveClass('max-sm:hidden');
    expect(screen.getByRole('button', { name: '次へ' })).toHaveClass('max-sm:hidden');
  });

  it('ヘッダーと compact では前へ/次へを隠さない', () => {
    const queue = createMockAudioQueueValue({
      queue: [createMockAudioQueueItem(7, 0), createMockAudioQueueItem(7, 1)]
    });
    const { unmount } = renderMini({ queue, variant: 'header' });
    expect(screen.getByRole('button', { name: '前へ' })).not.toHaveClass('max-sm:hidden');
    unmount();
    renderMini({ queue, variant: 'floating', compact: true });
    expect(screen.getByRole('button', { name: '次へ' })).not.toHaveClass('max-sm:hidden');
  });

  it('音声のみモードの前へ/次へは列の前後を送る', () => {
    const video = createMockPersistentVideoValue({
      session: createMockVideoSession({ fileCount: 3, fileIndex: 1, queueDriven: true })
    });
    const queue = createMockAudioQueueValue({
      queue: [
        createMockAudioQueueItem(5, 0, { kind: 'video' }),
        createMockAudioQueueItem(6, 0, { kind: 'video' })
      ],
      currentIndex: 0
    });
    renderMini({ video, queue });
    fireEvent.click(screen.getByRole('button', { name: '次へ' }));
    expect(queue.next).toHaveBeenCalled();
    // 同じ作品のファイル送りにはしない
    expect(video.openSession).not.toHaveBeenCalled();
  });

  it('音声のみモードの「再生を終了」は列ごと畳む', () => {
    const video = createMockPersistentVideoValue({
      session: createMockVideoSession({ queueDriven: true })
    });
    const queue = createMockAudioQueueValue({
      queue: [createMockAudioQueueItem(5, 0, { kind: 'video' })],
      currentIndex: 0
    });
    renderMini({ video, queue });
    fireEvent.click(screen.getByRole('button', { name: '再生を終了' }));
    expect(video.closeSession).toHaveBeenCalled();
    // 畳まないと次の項目が勝手に開き直る
    expect(queue.clearQueue).toHaveBeenCalled();
  });

  it('音声のみで続けている単発の動画を出し、前へ/次へはファイル送り（印を残す）・終了はキューを畳まない', () => {
    const video = createMockPersistentVideoValue({
      session: createMockVideoSession({ fileCount: 3, fileIndex: 1, audioOnly: true })
    });
    const queue = createMockAudioQueueValue({ queue: [] });
    renderMini({ video, queue });
    expect(screen.getByTestId('mini-player-subtitle')).toHaveTextContent('音声のみ');
    fireEvent.click(screen.getByRole('button', { name: '次へ' }));
    expect(video.openSession).toHaveBeenCalledWith(
      expect.objectContaining({ fileIndex: 2, audioOnly: true })
    );
    fireEvent.click(screen.getByRole('button', { name: '再生を終了' }));
    expect(video.closeSession).toHaveBeenCalled();
    expect(queue.clearQueue).not.toHaveBeenCalled();
  });

  it('音声のみの印があっても PiP 中は「音声のみ」を出さない（映像が見えている）', () => {
    const video = createMockPersistentVideoValue({
      session: createMockVideoSession({ audioOnly: true }),
      pip: createMockPip({ active: true })
    });
    renderMini({ video });
    expect(screen.queryByTestId('mini-player-subtitle')).toBeNull();
  });

  it('動画 PiP 中は単一ファイルなら前へ/次へが disabled', () => {
    const video = createMockPersistentVideoValue({
      session: createMockVideoSession({ fileCount: 1, fileIndex: 0 }),
      pip: createMockPip({ active: true }),
      c: createMockController({ playing: true })
    });
    renderMini({ video });
    expect(screen.getByRole('button', { name: '前へ' })).toBeDisabled();
    expect(screen.getByRole('button', { name: '次へ' })).toBeDisabled();
    expect(screen.getByRole('button', { name: '一時停止' })).toBeInTheDocument();
  });

  it('header: 重ねバッジは「再生を終了」の右に出る', () => {
    const queue = createMockAudioQueueValue({ queue: [createMockAudioQueueItem(7, 0)] });
    renderMini({ queue, variant: 'header', layerCount: 2 });
    const stop = screen.getByRole('button', { name: '再生を終了' });
    const badge = screen.getByRole('button', { name: '重ねている再生を開く' });
    expect(stop.compareDocumentPosition(badge) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(badge).toHaveTextContent('2');
  });

  it('header: 層が無ければバッジは出ない', () => {
    const queue = createMockAudioQueueValue({ queue: [createMockAudioQueueItem(7, 0)] });
    renderMini({ queue, variant: 'header' });
    expect(screen.queryByRole('button', { name: '重ねている再生を開く' })).toBeNull();
  });

  it('floating: 層があればバッジが「再生を終了」の右に出る', () => {
    const queue = createMockAudioQueueValue({ queue: [createMockAudioQueueItem(7, 0)] });
    renderMini({ queue, variant: 'floating', layerCount: 2 });
    const stop = screen.getByRole('button', { name: '再生を終了' });
    const badge = screen.getByRole('button', { name: '重ねている再生を開く' });
    expect(stop.compareDocumentPosition(badge) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('floating: バッジを押すと重ねタブでパネルが開く（vs-backdrop が出る）', () => {
    const queue = createMockAudioQueueValue({ queue: [createMockAudioQueueItem(7, 0)] });
    renderMini({ queue, variant: 'floating', layerCount: 2 });
    fireEvent.click(screen.getByRole('button', { name: '重ねている再生を開く' }));
    expect(screen.getAllByTestId('overlay-layer-row')).toHaveLength(2);
    expect(screen.getByTestId('vs-backdrop')).toBeInTheDocument();
  });

  it('floating: 層が無ければバッジは出ない', () => {
    const queue = createMockAudioQueueValue({ queue: [createMockAudioQueueItem(7, 0)] });
    renderMini({ queue, variant: 'floating' });
    expect(screen.queryByRole('button', { name: '重ねている再生を開く' })).toBeNull();
  });

  it('header: バッジを押すと重ねタブでパネルが開く', async () => {
    const user = userEvent.setup();
    const queue = createMockAudioQueueValue({ queue: [createMockAudioQueueItem(7, 0)] });
    renderMini({ queue, variant: 'header', layerCount: 2 });
    await user.click(screen.getByRole('button', { name: '重ねている再生を開く' }));
    expect(await screen.findAllByTestId('overlay-layer-row')).toHaveLength(2);
    expect(screen.getByRole('tab', { name: /重ねている再生/ })).toHaveAttribute(
      'aria-selected',
      'true'
    );
  });

  it('header: パネルを開いたままバッジを押しても閉じない', async () => {
    const user = userEvent.setup();
    const queue = createMockAudioQueueValue({ queue: [createMockAudioQueueItem(7, 0)] });
    renderMini({ queue, variant: 'header', layerCount: 1 });
    await user.click(screen.getByRole('button', { name: '再生キューを開く' }));
    expect(await screen.findByTestId('mini-queue-list')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '重ねている再生を開く' }));
    expect(await screen.findByTestId('overlay-layer-row')).toBeInTheDocument();
  });
});
