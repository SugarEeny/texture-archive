import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { WaveformRuler } from './WaveformRuler';

describe('WaveformRuler', () => {
  it('チップ段に A / B の時刻を精密形式で出す', () => {
    render(
      <WaveformRuler
        view={{ startSec: 80, spanSec: 30 }}
        widthPx={600}
        range={{ a: 83.456, b: 101.02 }}
      />
    );
    // 画面内のチップには矢印を付けない（▸ / ◂ は画面外の端チップだけ）
    expect(screen.getByText('A 00:01:23.456')).toBeTruthy();
    expect(screen.getByText('B 00:01:41.020')).toBeTruthy();
    expect(screen.getByTestId('waveform-ruler-chips').textContent).not.toMatch(/[▸◂]/);
  });

  it('画面外の端は端チップになり、押すとその時刻を中央へ寄せる要求を出す', () => {
    const onCenterOn = vi.fn();
    render(
      <WaveformRuler
        view={{ startSec: 90, spanSec: 5 }}
        widthPx={600}
        range={{ a: 83.456, b: 101.02 }}
        onCenterOn={onCenterOn}
      />
    );
    fireEvent.click(screen.getByRole('button', { name: /^◂ A 00:01:23\.456/ }));
    expect(onCenterOn).toHaveBeenLastCalledWith(83.456);
    fireEvent.click(screen.getByRole('button', { name: /^B 00:01:41\.020 ▸/ }));
    expect(onCenterOn).toHaveBeenLastCalledWith(101.02);
  });

  it('画面内の端は端チップにしない', () => {
    render(
      <WaveformRuler
        view={{ startSec: 80, spanSec: 30 }}
        widthPx={600}
        range={{ a: 83.456, b: 101.02 }}
      />
    );
    expect(screen.queryAllByRole('button')).toHaveLength(0);
  });

  it('目盛り段に表示範囲内の目盛りを出す', () => {
    render(<WaveformRuler view={{ startSec: 80, spanSec: 10 }} widthPx={640} range={null} />);
    const ticks = screen.getByTestId('waveform-ruler-ticks');
    expect(ticks.textContent).toContain('1:20');
    expect(ticks.textContent).toContain('1:30');
    expect(ticks.children.length).toBeGreaterThan(2);
  });

  it('チップ段と目盛り段ははみ出しを切る（右端の目盛りのラベルが欄の外へ出ると、ドラッグ中に横スクロールバーが出入りしてモーダルが揺れた）', () => {
    render(<WaveformRuler view={{ startSec: 0, spanSec: 10 }} widthPx={600} range={null} />);
    expect(screen.getByTestId('waveform-ruler-chips').className).toContain('overflow-hidden');
    expect(screen.getByTestId('waveform-ruler-ticks').className).toContain('overflow-hidden');
  });
});
