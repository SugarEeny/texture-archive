import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { OverlayLayerList } from './OverlayLayerList';
import {
  OverlayPlaybackMockProvider,
  createLayerRefGetter,
  createMockOverlayLayer,
  createMockOverlayPlaybackValue
} from '../../test-utils/mockOverlayPlayback';

function setup(count = 2, compact = false) {
  const layers = Array.from({ length: count }, (_, i) =>
    createMockOverlayLayer({ id: `a:${i + 1}:0`, contentId: i + 1, title: `層${i + 1}` })
  );
  const els = Object.fromEntries(
    layers.map((l) => [l.id, document.createElement('audio')])
  ) as Record<string, HTMLAudioElement>;
  const value = createMockOverlayPlaybackValue({
    layers,
    getLayerElementRef: createLayerRefGetter(els)
  });
  render(
    <OverlayPlaybackMockProvider value={value}>
      <OverlayLayerList compact={compact} />
    </OverlayPlaybackMockProvider>
  );
  return { value, els, layers };
}

function startPlaying(el: HTMLAudioElement) {
  Object.defineProperty(el, 'paused', { value: false, configurable: true });
  act(() => {
    el.dispatchEvent(new Event('play'));
  });
}

describe('OverlayLayerList', () => {
  beforeEach(() => {
    vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
    vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});
  });
  afterEach(() => vi.restoreAllMocks());

  it('見出しと行を layers の順に出し、フッターの案内がある', () => {
    setup();
    expect(screen.getByText('一括操作')).toBeInTheDocument();
    const titles = screen.getAllByTestId('overlay-layer-row').map((r) => r.textContent);
    expect(titles[0]).toContain('層1');
    expect(titles[1]).toContain('層2');
    expect(
      screen.getByText('作品カードの「…」や詳細の再生ボタン横の「重ねて再生」から追加')
    ).toBeInTheDocument();
  });

  it('全部止まっていれば「全体を再開」で全層を play する', async () => {
    setup();
    await userEvent.click(screen.getByRole('button', { name: '全体を再開' }));
    expect(HTMLMediaElement.prototype.play).toHaveBeenCalledTimes(2);
  });

  it('1 本でも鳴っていれば「全体を一時停止」になり、押すと全層を pause する', async () => {
    const { els, layers } = setup();
    startPlaying(els[layers[0].id]);
    await userEvent.click(screen.getByRole('button', { name: '全体を一時停止' }));
    expect(HTMLMediaElement.prototype.pause).toHaveBeenCalledTimes(2);
  });

  it('全部止まると表示が「全体を再開」へ戻る', () => {
    const { els, layers } = setup();
    const el = els[layers[0].id];
    startPlaying(el);
    expect(screen.getByRole('button', { name: '全体を一時停止' })).toBeInTheDocument();
    Object.defineProperty(el, 'paused', { value: true, configurable: true });
    act(() => {
      el.dispatchEvent(new Event('pause'));
    });
    expect(screen.getByRole('button', { name: '全体を再開' })).toBeInTheDocument();
  });

  it('すべて停止で clearAll', async () => {
    const { value } = setup();
    await userEvent.click(screen.getByRole('button', { name: 'すべて停止' }));
    expect(value.clearAll).toHaveBeenCalledTimes(1);
  });

  it('メインの要素には触らない（層の要素だけを操作する）', async () => {
    const main = document.createElement('audio');
    const mainPlay = vi.fn();
    main.play = mainPlay;
    setup();
    await userEvent.click(screen.getByRole('button', { name: '全体を再開' }));
    expect(mainPlay).not.toHaveBeenCalled();
  });

  it('層が 0 本なら空表示とフッターだけで一括操作は出ない', () => {
    setup(0);
    expect(screen.getByText('重ねている再生はありません')).toBeInTheDocument();
    expect(screen.getByText(/「重ねて再生」から追加/)).toBeInTheDocument();
    expect(screen.queryByText('一括操作')).toBeNull();
  });

  it('層の一覧だけが px 固定の max-h でスクロールする（ステージと一括操作は外）', () => {
    setup();
    const scroller = document.querySelector('.overflow-y-auto');
    expect(scroller).toHaveClass('max-h-[280px]');
    expect(scroller).not.toContainElement(screen.getByText('一括操作'));
  });

  it('compact: 詰めた行だけを出し、ステージ・一括操作・追加の案内は出さない', () => {
    setup(2, true);
    expect(screen.getAllByTestId('overlay-layer-row')).toHaveLength(2);
    expect(screen.queryByText('一括操作')).toBeNull();
    expect(screen.queryByTestId('overlay-stage')).toBeNull();
    expect(screen.queryByText(/「重ねて再生」から追加/)).toBeNull();
    expect(screen.queryByRole('button', { name: '全体を再開' })).toBeNull();
    expect(document.querySelector('.overflow-y-auto')).toHaveClass('max-h-[176px]');
  });
});
