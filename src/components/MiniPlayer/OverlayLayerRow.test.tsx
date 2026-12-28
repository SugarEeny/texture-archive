import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { OverlayLayerRow } from './OverlayLayerRow';
import {
  OverlayPlaybackMockProvider,
  createLayerRefGetter,
  createMockOverlayLayer,
  createMockOverlayPlaybackValue,
  type OverlayPlaybackMockValue
} from '../../test-utils/mockOverlayPlayback';
import type { OverlayLayer } from '../../utils/overlayLayers';
import * as volumeSupport from '../../utils/mediaVolumeSupport';

function setup(
  layerOver: Partial<OverlayLayer> = {},
  ctxOver: Partial<OverlayPlaybackMockValue> = {}
) {
  const layer = createMockOverlayLayer(layerOver);
  const el = document.createElement(layer.kind === 'video' ? 'video' : 'audio');
  const value = createMockOverlayPlaybackValue({
    layers: [layer],
    getLayerElementRef: createLayerRefGetter({ [layer.id]: el }),
    ...ctxOver
  });
  render(
    <OverlayPlaybackMockProvider value={value}>
      <OverlayLayerRow layer={layer} />
    </OverlayPlaybackMockProvider>
  );
  return { layer, el, value };
}

describe('OverlayLayerRow', () => {
  beforeEach(() => {
    vi.spyOn(volumeSupport, 'canSetMediaVolume').mockReturnValue(true);
    vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
    vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});
  });
  afterEach(() => vi.restoreAllMocks());

  it('題名と種別タグを出す', () => {
    setup();
    expect(screen.getByText('雨音')).toBeInTheDocument();
    expect(screen.getByText('音声')).toBeInTheDocument();
  });

  it('再生ボタンで要素の play が呼ばれる', async () => {
    setup();
    await userEvent.click(screen.getByRole('button', { name: '再生' }));
    expect(HTMLMediaElement.prototype.play).toHaveBeenCalled();
  });

  it('再生中は一時停止ボタンになり pause が呼ばれる', async () => {
    const { el } = setup();
    Object.defineProperty(el, 'paused', { value: false, configurable: true });
    act(() => {
      el.dispatchEvent(new Event('play'));
    });
    await userEvent.click(screen.getByRole('button', { name: '一時停止' }));
    expect(HTMLMediaElement.prototype.pause).toHaveBeenCalled();
  });

  it('ミュートボタンで要素が muted になる', async () => {
    const { el } = setup();
    await userEvent.click(screen.getByRole('button', { name: 'ミュート' }));
    expect(el.muted).toBe(true);
  });

  it('音量スライダーは canSetMediaVolume が true の時だけ出る', () => {
    setup();
    expect(screen.getByLabelText('音量')).toBeInTheDocument();
  });

  it('canSetMediaVolume が false なら音量スライダーを出さずミュートは残す', () => {
    vi.spyOn(volumeSupport, 'canSetMediaVolume').mockReturnValue(false);
    setup();
    expect(screen.queryByLabelText('音量')).toBeNull();
    expect(screen.getByRole('button', { name: 'ミュート' })).toBeInTheDocument();
  });

  it('ループで setLoop(id, 反転値) が呼ばれ、ON は primary-soft', async () => {
    const { value, layer } = setup();
    await userEvent.click(screen.getByRole('button', { name: 'ループ' }));
    expect(value.setLoop).toHaveBeenCalledWith(layer.id, true);
  });

  it('ループ ON の行は bg-primary-soft text-primary', () => {
    setup({ loop: true });
    const btn = screen.getByRole('button', { name: 'ループ' });
    expect(btn).toHaveClass('bg-primary-soft', 'text-primary');
  });

  it('シークのキー操作で要素の currentTime が動く', () => {
    const { el } = setup();
    Object.defineProperty(el, 'duration', { value: 60, configurable: true });
    act(() => {
      el.dispatchEvent(new Event('durationchange'));
    });
    const [seekThumb] = screen.getAllByRole('slider');
    fireEvent.keyDown(seekThumb, { key: 'ArrowRight' });
    expect(el.currentTime).toBe(1);
  });

  it('重ねを外すで removeLayer が呼ばれる', async () => {
    const { value, layer } = setup();
    await userEvent.click(screen.getByRole('button', { name: '重ねを外す' }));
    expect(value.removeLayer).toHaveBeenCalledWith(layer.id);
  });

  it('動画の層は「映像を出す」で setStage が呼ばれる', async () => {
    const { value, layer } = setup({ id: 'v:2:0', kind: 'video' });
    await userEvent.click(screen.getByRole('button', { name: '映像を出す' }));
    expect(value.setStage).toHaveBeenCalledWith(layer.id);
  });

  it('ステージ表示中の行は「映像を表示中」で text-primary', () => {
    setup({ id: 'v:2:0', kind: 'video' }, { stageLayerId: 'v:2:0' });
    const btn = screen.getByRole('button', { name: '映像を表示中' });
    expect(btn).toHaveClass('text-primary');
    expect(screen.queryByRole('button', { name: '映像を出す' })).toBeNull();
  });

  it('音声の層・音だけの動画には「映像を出す」が無い', () => {
    setup({ id: 'v:2:0', kind: 'video', audioOnly: true });
    expect(screen.queryByRole('button', { name: /映像を/ })).toBeNull();
    expect(screen.getByText('動画・音だけ')).toBeInTheDocument();
  });

  it('loading の間は「準備中」を出す', () => {
    setup({ id: 'v:2:0', kind: 'video' }, { layerStatus: { 'v:2:0': { status: 'loading' } } });
    expect(screen.getByText('準備中')).toBeInTheDocument();
  });

  it('buffering の間も「準備中」を出す', () => {
    const { el } = setup();
    act(() => {
      el.dispatchEvent(new Event('waiting'));
    });
    expect(screen.getByText('準備中')).toBeInTheDocument();
  });

  it('error は errorMessage を出し、再生・シークは無効で外すは有効', () => {
    setup(
      { id: 'v:2:0', kind: 'video' },
      { layerStatus: { 'v:2:0': { status: 'error', errorMessage: '再生できません' } } }
    );
    expect(screen.getByText('再生できません')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '再生' })).toBeDisabled();
    expect(screen.getByLabelText('シーク')).toHaveAttribute('data-disabled');
    expect(screen.getByRole('button', { name: '重ねを外す' })).toBeEnabled();
  });
});
