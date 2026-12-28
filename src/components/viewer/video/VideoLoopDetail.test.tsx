import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { createMockContentDetail } from '../../../test-utils/mockContentDetail';
import type { UseLoopRangeResult } from '../../../hooks/viewer/useLoopRange';
import { VideoLoopDetail } from './VideoLoopDetail';

const getPeaks = vi.fn();
vi.mock('../../../services/api/waveformApi', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../services/api/waveformApi')>();
  return {
    ...actual,
    getPeaks: (...a: unknown[]) => getPeaks(...a),
    getPeaksFile: vi.fn(),
    getPeaksWindow: vi.fn(() => new Promise(() => {}))
  };
});

function makeLoop(range: UseLoopRangeResult['range']): UseLoopRangeResult {
  return {
    range,
    toggle: vi.fn(),
    startFromBookmark: vi.fn(),
    nudge: vi.fn(),
    clear: vi.fn(),
    noteWrap: vi.fn()
  };
}

const LOOPING = { phase: 'looping' as const, a: 10, b: 27.5, count: 0 };
const content = createMockContentDetail({ id: 9, title: '動画作品' });

function setup(over: Partial<React.ComponentProps<typeof VideoLoopDetail>> = {}) {
  const loop = over.loop ?? makeLoop(LOOPING);
  const onClose = vi.fn();
  const view = render(
    <VideoLoopDetail
      open
      onClose={onClose}
      content={content}
      fileIndex={0}
      audioIndex={1}
      duration={120}
      fps={30}
      title='動画作品'
      loop={loop}
      {...over}
    />
  );
  return { loop, onClose, ...view };
}

describe('VideoLoopDetail', () => {
  it('反映で startFromBookmark(ms, ms) を呼ぶ。波形は今選んでいる音声トラックを見る', async () => {
    getPeaks.mockResolvedValue({ status: 'unsupported' });
    const { loop } = setup();
    fireEvent.click(await screen.findByRole('button', { name: '区間を反映' }));
    expect(loop.startFromBookmark).toHaveBeenCalledWith(10000, 27500);
    expect(getPeaks).toHaveBeenCalledWith(9, { fileIndex: 0, audioIndex: 1 }, expect.anything());
  });

  it('fps があればコマ対（A / B の直前コマ）を出す', async () => {
    getPeaks.mockResolvedValue({ status: 'unsupported' });
    setup();
    expect(await screen.findByTestId('loop-frame-pair')).toBeTruthy();
    expect(screen.getByText('#300 @30fps')).toBeTruthy();
  });

  it('fps が無ければコマ対を出さず、モーダルは動く', async () => {
    getPeaks.mockResolvedValue({ status: 'unsupported' });
    setup({ fps: null });
    expect(await screen.findByRole('button', { name: '区間を反映' })).toBeTruthy();
    expect(screen.queryByTestId('loop-frame-pair')).toBeNull();
  });

  it('ループが確定していない・長さが不明なら何も描かない', () => {
    const off = makeLoop({ phase: 'off', a: null, b: null, count: 0 });
    const { container } = setup({ loop: off });
    expect(container.firstChild).toBeNull();
  });
});
