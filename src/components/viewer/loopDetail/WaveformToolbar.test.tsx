import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { WaveformToolbar } from './WaveformToolbar';

function setup(hasRange = true, disabled = false) {
  const h = {
    onSlider: vi.fn(),
    onZoomOut: vi.fn(),
    onZoomIn: vi.fn(),
    onShowAll: vi.fn(),
    onShowRange: vi.fn()
  };
  render(
    <WaveformToolbar
      view={{ startSec: 0, spanSec: 25 }}
      duration={100}
      hasRange={hasRange}
      disabled={disabled}
      {...h}
    />
  );
  return h;
}

describe('WaveformToolbar', () => {
  it('disabled なら全ての操作を無効にする（波形の読み込み前に同じ高さで場所を取るため）', () => {
    setup(true, true);
    for (const name of ['縮小', '拡大', '全体', '区間に合わせる']) {
      expect(screen.getByRole('button', { name })).toHaveProperty('disabled', true);
    }
    expect(screen.getByRole('slider').closest('[data-disabled]')).toBeTruthy();
  });

  it('倍率を表示する', () => {
    setup();
    expect(screen.getByText('×4')).toBeTruthy();
  });

  it('各ボタンが対応するコールバックを呼ぶ', () => {
    const h = setup();
    fireEvent.click(screen.getByRole('button', { name: '縮小' }));
    fireEvent.click(screen.getByRole('button', { name: '拡大' }));
    fireEvent.click(screen.getByRole('button', { name: '全体' }));
    fireEvent.click(screen.getByRole('button', { name: '区間に合わせる' }));
    expect(h.onZoomOut).toHaveBeenCalledTimes(1);
    expect(h.onZoomIn).toHaveBeenCalledTimes(1);
    expect(h.onShowAll).toHaveBeenCalledTimes(1);
    expect(h.onShowRange).toHaveBeenCalledTimes(1);
  });

  it('区間が無ければ [区間に合わせる] は押せない', () => {
    setup(false);
    expect(screen.getByRole('button', { name: '区間に合わせる' })).toHaveProperty('disabled', true);
  });

  it('スライダーはキー操作で onSlider を呼ぶ', () => {
    const h = setup();
    fireEvent.keyDown(screen.getByRole('slider'), { key: 'End' });
    expect(h.onSlider).toHaveBeenCalledWith(1);
  });
});
