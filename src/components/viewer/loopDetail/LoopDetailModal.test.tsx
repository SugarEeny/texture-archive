import { act, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { resetWaveformPeaksForTest } from '@/hooks/viewer/useWaveformPeaks';
import { useIsMobileLayout } from '@/hooks/useIsMobileLayout';
import { CLOSE_ANIM_MS } from '@/hooks/useBottomSheetDrag';
import { LoopDetailModal } from './LoopDetailModal';

const getPeaks = vi.fn();
const getPeaksFile = vi.fn();
vi.mock('@/services/api/waveformApi', () => ({
  getPeaks: (...a: unknown[]) => getPeaks(...a),
  getPeaksFile: (...a: unknown[]) => getPeaksFile(...a),
  getPeaksWindow: vi.fn(() => new Promise(() => {})),
  getLoopSeamUrl: () => '/seam.wav'
}));
vi.mock('@/hooks/useIsMobileLayout', () => ({ useIsMobileLayout: vi.fn(() => false) }));

/** 10ms 刻み・count 区間の .peaks（形式は src/types/waveform.ts） */
function peaksBuffer(count: number): ArrayBuffer {
  const buf = new ArrayBuffer(24 + count * 2);
  const dv = new DataView(buf);
  'TAPK'.split('').forEach((c, i) => dv.setUint8(i, c.charCodeAt(0)));
  dv.setUint16(4, 1, true);
  dv.setUint32(8, 10_000, true);
  dv.setUint32(12, count, true);
  dv.setUint32(16, count * 10, true);
  for (let i = 0; i < count; i++) {
    dv.setInt8(24 + i * 2, -40);
    dv.setInt8(25 + i * 2, 40);
  }
  return buf;
}

function setup() {
  const onApply = vi.fn<(startMs: number, endMs: number) => void>();
  const onClose = vi.fn<() => void>();
  render(
    <LoopDetailModal
      open
      onClose={onClose}
      kind='audio'
      contentId={1}
      fileIndex={0}
      duration={60}
      initial={{ a: 10, b: 27.564 }}
      title='作品名'
      subtitle='track01.flac'
      onApply={onApply}
    />
  );
  return { onApply, onClose };
}

describe('LoopDetailModal', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetWaveformPeaksForTest();
    vi.mocked(useIsMobileLayout).mockReturnValue(false);
    getPeaks.mockResolvedValue({ status: 'unsupported' });
  });

  it('見出し・作品名とトラック名・区間の長さを出す', async () => {
    setup();
    expect(await screen.findByText('区間 17.564 秒')).toBeTruthy();
    expect(screen.getByText('作品名 ・ track01.flac')).toBeTruthy();
  });

  it('[区間を反映] は変更が無くても ms で onApply し、閉じる', async () => {
    const { onApply, onClose } = setup();
    fireEvent.click(await screen.findByRole('button', { name: '区間を反映' }));
    expect(onApply).toHaveBeenCalledWith(10000, 27564);
    expect(onClose).toHaveBeenCalled();
  });

  it('A 端を動かしてから反映すると動かした値が渡る', async () => {
    const { onApply } = setup();
    fireEvent.click(await screen.findByRole('button', { name: 'A 端を 0.1 秒進める' }));
    fireEvent.click(screen.getByRole('button', { name: '区間を反映' }));
    expect(onApply).toHaveBeenCalledWith(10100, 27564);
  });

  it('[キャンセル] は onApply せず閉じる', async () => {
    const { onApply, onClose } = setup();
    fireEvent.click(await screen.findByRole('button', { name: 'キャンセル' }));
    expect(onApply).not.toHaveBeenCalled();
    expect(onClose).toHaveBeenCalled();
  });

  it('peaks の状態ごとの案内を出す', async () => {
    getPeaks.mockResolvedValue({ status: 'pending', retryAfterMs: 100000 });
    setup();
    expect(await screen.findByText('波形を作成中…')).toBeTruthy();
  });

  it('unsupported / failed の案内', async () => {
    setup();
    expect(await screen.findByText('音声がありません')).toBeTruthy();
  });

  it('failed の案内', async () => {
    getPeaks.mockResolvedValue({ status: 'failed' });
    setup();
    expect(await screen.findByText('波形を読み込めませんでした')).toBeTruthy();
  });

  it('読み込み前も ready と同じ骨組み（操作行は無効）で場所を取り、読み込みで高さが変わらない', async () => {
    getPeaks.mockResolvedValue({ status: 'pending', retryAfterMs: 100000 });
    setup();
    expect(await screen.findByText('波形を作成中…')).toBeTruthy();
    expect(screen.getByRole('button', { name: '全体' })).toHaveProperty('disabled', true);
    expect(screen.getByRole('button', { name: '区間に合わせる' })).toHaveProperty('disabled', true);
  });

  it('ready ならミニマップと拡大波形を出す', async () => {
    getPeaks.mockResolvedValue({ status: 'ready', name: 'x', bucketSec: 0.01, count: 100 });
    getPeaksFile.mockResolvedValue(peaksBuffer(100));
    setup();
    expect(await screen.findByTestId('waveform-minimap')).toBeTruthy();
    expect(screen.getByTestId('waveform-detail-canvas')).toBeTruthy();
    expect(screen.getByRole('button', { name: '全体' })).toBeTruthy();
  });

  it('SP では下シートで開き、キャンセルは滑り終わりに閉じる', async () => {
    vi.mocked(useIsMobileLayout).mockReturnValue(true);
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const { onClose } = setup();
    expect(screen.getByTestId('bookmark-sheet-panel')).toBeTruthy();
    fireEvent.click(await screen.findByRole('button', { name: 'キャンセル' }));
    await act(async () => {
      vi.advanceTimersByTime(CLOSE_ANIM_MS + 50);
    });
    expect(onClose).toHaveBeenCalled();
    vi.useRealTimers();
  });

  it('PC では下シートを使わない', async () => {
    setup();
    await screen.findByText('区間 17.564 秒');
    expect(screen.queryByTestId('bookmark-sheet-panel')).toBeNull();
  });
});
