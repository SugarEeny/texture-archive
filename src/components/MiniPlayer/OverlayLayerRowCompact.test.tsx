import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { OverlayLayerRowCompact } from './OverlayLayerRowCompact';
import {
  OverlayPlaybackMockProvider,
  createLayerRefGetter,
  createMockOverlayLayer,
  createMockOverlayPlaybackValue,
  type OverlayPlaybackMockValue
} from '../../test-utils/mockOverlayPlayback';
import type { OverlayLayer } from '../../utils/overlayLayers';
import type { OverlaySurface } from './overlaySurface';

function setup(
  layerOver: Partial<OverlayLayer> = {},
  ctxOver: Partial<OverlayPlaybackMockValue> = {},
  surface: OverlaySurface = 'popover'
) {
  const layer = createMockOverlayLayer(layerOver);
  const el = document.createElement('audio');
  const value = createMockOverlayPlaybackValue({
    layers: [layer],
    getLayerElementRef: createLayerRefGetter({ [layer.id]: el }),
    ...ctxOver
  });
  render(
    <OverlayPlaybackMockProvider value={value}>
      <OverlayLayerRowCompact layer={layer} surface={surface} />
    </OverlayPlaybackMockProvider>
  );
  return { layer, el, value };
}

describe('OverlayLayerRowCompact', () => {
  beforeEach(() => {
    vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
    vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});
  });
  afterEach(() => vi.restoreAllMocks());

  it('題名・種別タグ・経過時間（全長なし）を 1 行に出す', () => {
    setup();
    expect(screen.getByText('雨音')).toBeInTheDocument();
    expect(screen.getByText('音声')).toBeInTheDocument();
    expect(screen.getByText('0:00')).toBeInTheDocument();
    expect(screen.getByTestId('overlay-layer-row')).toHaveClass('h-11');
  });

  it('音だけの動画は「動画・音だけ」。ステージの操作・音量スライダーは無い', () => {
    setup({ id: 'v:2:0', kind: 'video', audioOnly: true });
    expect(screen.getByText('動画・音だけ')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /映像を/ })).toBeNull();
    expect(screen.queryByLabelText('音量')).toBeNull();
  });

  it('動画の層でも映像を出す操作は出さない（詰めた表示にステージは無い）', () => {
    setup({ id: 'v:2:0', kind: 'video' });
    expect(screen.queryByRole('button', { name: /映像を/ })).toBeNull();
  });

  it('再生・ミュート・ループ・外すが効く', async () => {
    const { value, layer, el } = setup();
    await userEvent.click(screen.getByRole('button', { name: '再生' }));
    expect(HTMLMediaElement.prototype.play).toHaveBeenCalled();
    await userEvent.click(screen.getByRole('button', { name: 'ミュート' }));
    expect(el.muted).toBe(true);
    await userEvent.click(screen.getByRole('button', { name: 'ループ' }));
    expect(value.setLoop).toHaveBeenCalledWith(layer.id, true);
    await userEvent.click(screen.getByRole('button', { name: '重ねを外す' }));
    expect(value.removeLayer).toHaveBeenCalledWith(layer.id);
  });

  it('シークのキー操作で要素の currentTime が動く', () => {
    const { el } = setup();
    Object.defineProperty(el, 'duration', { value: 60, configurable: true });
    act(() => {
      el.dispatchEvent(new Event('durationchange'));
    });
    const [thumb] = screen.getAllByRole('slider');
    thumb.focus();
    act(() => {
      thumb.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    });
    expect(el.currentTime).toBe(1);
  });

  it('error は errorMessage を出し、再生とシークは無効・外すは有効', () => {
    setup({}, { layerStatus: { 'a:1:0': { status: 'error', errorMessage: '再生できません' } } });
    expect(screen.getByText('再生できません')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '再生' })).toBeDisabled();
    expect(screen.getByLabelText('シーク')).toHaveAttribute('data-disabled');
    expect(screen.getByRole('button', { name: '重ねを外す' })).toBeEnabled();
  });

  it('floating の面ではホバーが FLOATING_HOVER（bg-accent ではない）', () => {
    setup({}, {}, 'floating');
    const btn = screen.getByRole('button', { name: '再生' });
    expect(btn.className).toContain('hover:bg-black/[0.06]');
    expect(btn.className).not.toContain('hover:bg-accent');
  });
});
