import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { VideoTransport } from './VideoTransport';
import { videoSeekSteps } from '../../utils/videoSeekSteps';
import type { usePreviewVideoTransport } from './usePreviewVideoTransport';

type Transport = ReturnType<typeof usePreviewVideoTransport>;

function makeTransport(over: Partial<Transport> = {}): Transport {
  return {
    descriptor: null,
    error: false,
    isPlaying: false,
    currentTime: 754.56,
    duration: 1450,
    seeking: false,
    buffering: false,
    togglePlay: vi.fn(),
    seekTo: vi.fn(),
    step: vi.fn(),
    scrub: {
      scrubSec: null,
      onPointerDown: vi.fn(),
      onPointerUp: vi.fn(),
      onValueChange: vi.fn(),
      onValueCommit: vi.fn()
    },
    steps: videoSeekSteps(),
    seekText: '12:34.56',
    setSeekText: vi.fn(),
    commitSeekText: vi.fn(),
    cancelSeekText: vi.fn(),
    ...over
  };
}

describe('VideoTransport', () => {
  it('時刻入力・総時間・8 個のステップボタンを出す', () => {
    render(<VideoTransport transport={makeTransport()} />);
    expect(screen.getByLabelText('再生位置')).toHaveValue('12:34.56');
    expect(screen.getByText('24:10')).toBeInTheDocument();
    for (const label of ['-60s', '-10s', '-1s', '-1f', '+1f', '+1s', '+10s', '+60s']) {
      expect(screen.getByRole('button', { name: label })).toBeInTheDocument();
    }
  });

  it('ステップボタンは step(deltaSec) を呼ぶ', async () => {
    const t = makeTransport();
    render(<VideoTransport transport={t} />);
    await userEvent.click(screen.getByRole('button', { name: '-10s' }));
    await userEvent.click(screen.getByRole('button', { name: '+1f' }));
    expect(t.step).toHaveBeenNthCalledWith(1, -10);
    expect(t.step).toHaveBeenNthCalledWith(2, expect.closeTo(1 / 30));
  });

  it('メタデータが読めるまで（duration 0）は時刻入力とコマ送りが無効', () => {
    render(<VideoTransport transport={makeTransport({ duration: 0 })} />);
    expect(screen.getByLabelText('再生位置')).toBeDisabled();
    expect(screen.getByRole('button', { name: '+1f' })).toBeDisabled();
  });

  it('再生ボタン（PC 用と SP 用）はどちらも togglePlay を呼ぶ・再生中は「一時停止」', async () => {
    const t = makeTransport();
    const { rerender } = render(<VideoTransport transport={t} />);
    const buttons = screen.getAllByRole('button', { name: '再生' });
    expect(buttons).toHaveLength(2);
    await userEvent.click(buttons[0]);
    await userEvent.click(buttons[1]);
    expect(t.togglePlay).toHaveBeenCalledTimes(2);
    rerender(<VideoTransport transport={makeTransport({ isPlaying: true })} />);
    expect(screen.getAllByRole('button', { name: '一時停止' })).toHaveLength(2);
  });

  it('SP ではステップが 44px 高', () => {
    render(<VideoTransport transport={makeTransport()} />);
    expect(screen.getByRole('button', { name: '-60s' }).className).toContain('h-11');
  });

  it('時刻入力の Enter は commitSeekText', async () => {
    const t = makeTransport();
    render(<VideoTransport transport={t} />);
    await userEvent.type(screen.getByLabelText('再生位置'), '{Enter}');
    expect(t.commitSeekText).toHaveBeenCalled();
  });
});
