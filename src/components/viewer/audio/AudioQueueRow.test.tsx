import { afterEach, describe, it, expect, vi } from 'vitest';
import { act, render, screen, fireEvent } from '@testing-library/react';
import { DndContext } from '@dnd-kit/core';
import { SortableContext, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { AudioQueueRow } from './AudioQueueRow';
import { createMockAudioQueueItem } from '../../../test-utils/mockAudioQueue';
import { resetRowSwipeStoreForTest } from '../../../hooks/rowSwipeOpenStore';

/** タッチ端末（hover: none）かどうかを差し替える。jsdom の既定はホバーできる端末 */
function stubHover(none: boolean) {
  vi.stubGlobal(
    'matchMedia',
    vi.fn((query: string) => ({
      matches: query === '(hover: none)' ? none : false,
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn()
    }))
  );
}

function ptr(type: string, target: Element, x: number) {
  act(() => {
    target.dispatchEvent(
      new PointerEvent(type, {
        bubbles: true,
        pointerId: 1,
        pointerType: 'touch',
        clientX: x,
        clientY: 300
      })
    );
  });
}

function swipeLeft(row: Element) {
  ptr('pointerdown', row, 300);
  vi.advanceTimersByTime(300);
  ptr('pointermove', row, 240);
  ptr('pointerup', row, 240);
}

function renderRow(over: Partial<Parameters<typeof AudioQueueRow>[0]> = {}) {
  const props = {
    item: createMockAudioQueueItem(7, 0, { fileName: '01 朝のテーマ.mp3', durationMs: 180000 }),
    index: 0,
    isActive: false,
    isMixed: false,
    onPlayAt: vi.fn(),
    onRemove: vi.fn(),
    ...over
  };
  render(
    <DndContext>
      <SortableContext
        items={[`${props.item.contentId}:${props.item.fileIndex}`]}
        strategy={verticalListSortingStrategy}
      >
        <AudioQueueRow {...props} />
      </SortableContext>
    </DndContext>
  );
  return props;
}

describe('AudioQueueRow', () => {
  it('単一作品: トラック番号・タイトル・長さを表示する', () => {
    renderRow();
    expect(screen.getByText('1')).toBeInTheDocument();
    // メタデータが無いので拡張子を除いたファイル名へフォールバックする
    expect(screen.getByText('01 朝のテーマ')).toBeInTheDocument();
    expect(screen.getByText('3:00')).toBeInTheDocument();
  });

  it('メタデータの曲名があればファイル名より優先する', () => {
    renderRow({
      item: createMockAudioQueueItem(7, 0, {
        fileName: '01_track.mp3',
        trackTitle: '朝のテーマ'
      })
    });
    expect(screen.getByText('朝のテーマ')).toBeInTheDocument();
    expect(screen.queryByText('01_track')).not.toBeInTheDocument();
  });

  it('showTrackArtist が true ならトラックのアーティストを副行に出す', () => {
    renderRow({
      item: createMockAudioQueueItem(7, 0, { trackTitle: '朝のテーマ', trackArtist: '佐藤ひとし' }),
      showTrackArtist: true
    });
    expect(screen.getByText('佐藤ひとし')).toBeInTheDocument();
  });

  it('showTrackArtist が false ならアーティストを出さない（全曲同じ名前が並ぶのを避ける）', () => {
    renderRow({
      item: createMockAudioQueueItem(7, 0, { trackTitle: '朝のテーマ', trackArtist: '佐藤ひとし' }),
      showTrackArtist: false
    });
    expect(screen.queryByText('佐藤ひとし')).not.toBeInTheDocument();
  });

  /**
   * **isMixed は見せ方だけを決める**（ドラッグ可否とは切り離した）。
   * プレイリストでは1作品の曲でも並べ替えたいので、単一作品でもハンドルは出る。
   */
  it('単一作品: 作品サムネイルは出さないがドラッグハンドルは出る', () => {
    renderRow();
    expect(screen.queryByTestId('queue-row-thumb')).toBeNull();
    expect(screen.getByLabelText('並べ替え')).toBeInTheDocument();
  });

  it('sortable=false で並べ替えを止められる（他人の共有プレイリスト等）', () => {
    renderRow({ sortable: false });
    expect(screen.queryByLabelText('並べ替え')).toBeNull();
  });

  it('混在キュー: 作品サムネイル・作品名・ドラッグハンドルを表示する', () => {
    renderRow({ isMixed: true });
    expect(screen.getByTestId('queue-row-thumb')).toBeInTheDocument();
    expect(screen.getByText('作品7')).toBeInTheDocument();
    expect(screen.getByLabelText('並べ替え')).toBeInTheDocument();
  });

  describe('欠番（指し先が見つからない項目）', () => {
    /**
     * 黙って消すとユーザーが「何が入っていたか」を失い、直す手段も無くなる。
     * 色では示さない（design_system §1.3）ので沈めてバッジを添える。
     */
    it('欠番バッジを出し、再生トリガーを無効にする', () => {
      const onPlayAt = vi.fn();
      renderRow({ item: createMockAudioQueueItem(7, 0, { missing: true }), onPlayAt });
      expect(screen.getByText('欠番')).toBeInTheDocument();
      fireEvent.click(screen.getByTestId('audio-queue-row'));
      expect(onPlayAt).not.toHaveBeenCalled();
    });

    // 行全体に pointer-events-none を掛けると、壊れた項目を外す手段が無くなる
    it('欠番でも削除ボタンは押せる', () => {
      const onRemove = vi.fn();
      renderRow({ item: createMockAudioQueueItem(7, 0, { missing: true }), onRemove });
      fireEvent.click(screen.getByLabelText('キューから削除'));
      expect(onRemove).toHaveBeenCalled();
    });
  });

  // 音声は波形、動画はフィルム。kind をそのままアイコンへ写す（'audio' 固定にしない）
  it('動画項目の再生中アイコンは音声と出し分ける', () => {
    const audio = render(
      <DndContext>
        <SortableContext items={['7:0']} strategy={verticalListSortingStrategy}>
          <AudioQueueRow
            item={createMockAudioQueueItem(7, 0, { kind: 'audio' })}
            index={0}
            isActive
            isMixed={false}
            onPlayAt={vi.fn()}
            onRemove={vi.fn()}
          />
        </SortableContext>
      </DndContext>
    );
    const audioIcon = audio.getByTestId('now-playing-indicator').outerHTML;
    audio.unmount();

    const video = render(
      <DndContext>
        <SortableContext items={['7:0']} strategy={verticalListSortingStrategy}>
          <AudioQueueRow
            item={createMockAudioQueueItem(7, 0, { kind: 'video' })}
            index={0}
            isActive
            isMixed={false}
            onPlayAt={vi.fn()}
            onRemove={vi.fn()}
          />
        </SortableContext>
      </DndContext>
    );
    expect(video.getByTestId('now-playing-indicator').outerHTML).not.toBe(audioIcon);
  });

  it('混在キュー: thumbnailUrl が無い場合は音声の種別プレースホルダーを表示する', () => {
    renderRow({
      isMixed: true,
      item: createMockAudioQueueItem(7, 0, { thumbnailUrl: null })
    });
    expect(screen.getByRole('img', { name: '音声' })).toBeInTheDocument();
  });

  it('行クリックで onPlayAt(index) が呼ばれる', () => {
    const props = renderRow({ index: 2 });
    fireEvent.click(screen.getByTestId('audio-queue-row'));
    expect(props.onPlayAt).toHaveBeenCalledWith(2);
  });

  it('再生中の行はインジケータを表示する', () => {
    renderRow({ isActive: true });
    expect(screen.getByTestId('now-playing-indicator')).toBeInTheDocument();
  });

  it('削除ボタンで onRemove(index) が呼ばれ、行クリックは発火しない', () => {
    const props = renderRow({ index: 1 });
    fireEvent.click(screen.getByRole('button', { name: 'キューから削除' }));
    expect(props.onRemove).toHaveBeenCalledWith(1);
    expect(props.onPlayAt).not.toHaveBeenCalled();
  });

  describe('タッチ端末の左スワイプ', () => {
    afterEach(() => {
      vi.useRealTimers();
      vi.unstubAllGlobals();
      resetRowSwipeStoreForTest();
    });

    it('左へ引くと削除ボタンが出て、押すと onRemove(index) が呼ばれ、再生はしない', () => {
      vi.useFakeTimers();
      stubHover(true);
      const props = renderRow({ index: 3 });
      swipeLeft(screen.getByTestId('audio-queue-row'));
      const button = screen.getByRole('button', { name: 'キューから削除 01 朝のテーマ' });
      // 実機ではタップの pointerdown がスワイプ直後の click 抑止を解く
      ptr('pointerdown', button, 300);
      fireEvent.click(button);
      expect(props.onRemove).toHaveBeenCalledWith(3);
      expect(props.onPlayAt).not.toHaveBeenCalled();
    });

    // ホバーの無い端末では透明のまま押せてしまい、誤タップで消える。削除はスワイプに任せる
    it('タッチ端末では行内の × ボタンを隠す', () => {
      stubHover(true);
      renderRow();
      expect(screen.getByRole('button', { name: 'キューから削除' })).toHaveClass(
        '[@media(hover:none)]:hidden'
      );
    });

    // 長押しで並べ替えを始める指を、行のスワイプやタブ切り替えに取られないようにする
    it('並べ替えのつまみはスワイプの対象から外す', () => {
      stubHover(true);
      renderRow();
      expect(screen.getByRole('button', { name: '並べ替え' })).toHaveAttribute('data-no-tab-swipe');
    });

    it('PC ではスワイプの削除ボタンを出さない', () => {
      stubHover(false);
      renderRow();
      expect(
        screen.queryByRole('button', { name: 'キューから削除 01 朝のテーマ' })
      ).not.toBeInTheDocument();
    });
  });
});
