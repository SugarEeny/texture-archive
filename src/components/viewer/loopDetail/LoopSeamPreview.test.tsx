import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetWaveformPeaksForTest } from '@/hooks/viewer/useWaveformPeaks';
import { LoopSeamPreview } from './LoopSeamPreview';

const getPeaks = vi.fn();
vi.mock('@/services/api/waveformApi', () => ({
  getPeaks: (...a: unknown[]) => getPeaks(...a),
  getPeaksFile: vi.fn(),
  getLoopSeamUrl: (id: number, q: { aMs: number; bMs: number }) => `/seam/${id}/${q.aMs}-${q.bMs}`
}));

class FakeAudio {
  static instances: FakeAudio[] = [];
  src: string;
  onended: (() => void) | null = null;
  onerror: (() => void) | null = null;
  play = vi.fn(() => Promise.resolve());
  pause = vi.fn();
  removeAttribute = vi.fn();
  constructor(src: string) {
    this.src = src;
    FakeAudio.instances.push(this);
  }
}

function renderIt(draft = { a: 1, b: 5 }, onBeforePlay?: () => void) {
  return render(
    <LoopSeamPreview
      contentId={7}
      fileIndex={0}
      audioIndex={1}
      draft={draft}
      onBeforePlay={onBeforePlay}
    />
  );
}

describe('LoopSeamPreview', () => {
  beforeEach(() => {
    FakeAudio.instances = [];
    vi.stubGlobal('Audio', FakeAudio);
    resetWaveformPeaksForTest();
    getPeaks.mockReset();
    getPeaks.mockResolvedValue({ status: 'pending', retryAfterMs: 100000 });
  });
  afterEach(() => vi.unstubAllGlobals());

  it('クリックで主を止めてから下書きの a/b の URL を鳴らし、ボタンは停止に変わる', () => {
    const onBefore = vi.fn();
    renderIt({ a: 1, b: 5 }, onBefore);
    fireEvent.click(screen.getByRole('button', { name: '継ぎ目を試聴' }));
    expect(onBefore).toHaveBeenCalledTimes(1);
    expect(FakeAudio.instances[0].src).toBe('/seam/7/1000-5000');
    expect(FakeAudio.instances[0].play).toHaveBeenCalled();
    expect(screen.getByRole('button', { name: '試聴を停止' })).toBeTruthy();
  });

  it('再押下で止まり、a/b が動いても止まる', () => {
    const { rerender } = renderIt();
    fireEvent.click(screen.getByRole('button', { name: '継ぎ目を試聴' }));
    fireEvent.click(screen.getByRole('button', { name: '試聴を停止' }));
    expect(FakeAudio.instances[0].pause).toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: '継ぎ目を試聴' }));
    rerender(<LoopSeamPreview contentId={7} fileIndex={0} audioIndex={1} draft={{ a: 2, b: 5 }} />);
    expect(FakeAudio.instances[1].pause).toHaveBeenCalled();
    expect(screen.getByRole('button', { name: '継ぎ目を試聴' })).toBeTruthy();
  });

  it('閉じる（アンマウント）で止まる', () => {
    const { unmount } = renderIt();
    fireEvent.click(screen.getByRole('button', { name: '継ぎ目を試聴' }));
    unmount();
    expect(FakeAudio.instances[0].pause).toHaveBeenCalled();
  });

  it('音声なし（unsupported）ではボタンを出さない', async () => {
    getPeaks.mockResolvedValue({ status: 'unsupported' });
    renderIt();
    await vi.waitFor(() => expect(screen.queryByRole('button')).toBeNull());
  });
});
