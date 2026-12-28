import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { HourClock } from './HourClock';

const flat = (value: number) => Array.from({ length: 24 }, () => value);

const bars = () => screen.getAllByTestId('hour-clock-bar');
const fills = () => screen.getAllByTestId('hour-clock-fill');

describe('HourClock', () => {
  it('24時間ぶんの列を並べる', () => {
    render(<HourClock hours={flat(1)} />);

    expect(bars()).toHaveLength(24);
    expect(bars().map((b) => b.dataset.hour)).toEqual(
      Array.from({ length: 24 }, (_, i) => String(i))
    );
  });

  // 集計が途中までしか返らないケース。長さを直すのは呼び出し側でなくここの責務にする
  it('24個に満たない入力は0で埋める', () => {
    render(<HourClock hours={[5, 5]} />);

    expect(bars()).toHaveLength(24);
    expect(fills()[23]).toHaveStyle({ height: '0%' });
  });

  it('24個を超える入力は切り捨てる', () => {
    render(<HourClock hours={flat(1).concat([99, 99])} />);

    expect(bars()).toHaveLength(24);
  });

  it('最大値の列を満杯にして相対的な高さで並べる', () => {
    const hours = flat(0);
    hours[3] = 50;
    hours[9] = 100;
    render(<HourClock hours={hours} />);

    expect(fills()[9]).toHaveStyle({ height: '100%' });
    expect(fills()[3]).toHaveStyle({ height: '50%' });
  });

  it('値0の列は高さを持たない', () => {
    const hours = flat(0);
    hours[0] = 10;
    render(<HourClock hours={hours} />);

    expect(fills()[1]).toHaveStyle({ height: '0%' });
  });

  // 0 と「ごく僅かに有る」を見分けられるようにする（1/1000 でも線として残す）
  it('0より大きい値は最低限の高さを残す', () => {
    const hours = flat(0);
    hours[0] = 1000;
    hours[1] = 1;
    render(<HourClock hours={hours} />);

    expect(fills()[1]).toHaveStyle({ height: '4%' });
  });

  it('全て0でも例外にならず全列が空になる', () => {
    render(<HourClock hours={flat(0)} />);

    expect(fills().every((f) => f.style.height === '0%')).toBe(true);
  });

  it('列に時刻と値をツールチップで添える', () => {
    const hours = flat(0);
    hours[13] = 1234;
    render(<HourClock hours={hours} />);

    expect(screen.getByTitle('13時 1,234件')).toBeInTheDocument();
  });

  it('値の表記を差し替えられる', () => {
    const hours = flat(0);
    hours[13] = 3_600_000;
    render(<HourClock hours={hours} formatValue={(ms) => `${ms / 3_600_000}時間`} />);

    expect(screen.getByTitle('13時 1時間')).toBeInTheDocument();
  });

  it('6時間ごとの目盛りを添える', () => {
    render(<HourClock hours={flat(1)} />);

    for (const label of ['0時', '6時', '12時', '18時']) {
      expect(screen.getByText(label)).toBeInTheDocument();
    }
  });

  // トラックと塗りはテーマトークン / パレットで持つ（ライト・ダークどちらでも見える）
  it('トラックは凹み面のトークンで塗る', () => {
    render(<HourClock hours={flat(1)} />);

    expect(bars()[0].className).toContain('bg-muted');
  });
});
