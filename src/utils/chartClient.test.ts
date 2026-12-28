import { describe, it, expect, beforeEach } from 'vitest';
import { loadRecharts, resetRechartsForTest } from './chartClient';

beforeEach(() => {
  resetRechartsForTest();
});

describe('loadRecharts', () => {
  it('統計ページで使う描画部品が一式そろっている', async () => {
    // recharts 3.x のコンポーネントは forwardRef などで包まれており function とは限らないので、
    // 「型」ではなく「揃っているか」を見る
    const recharts = await loadRecharts();
    for (const name of [
      'ResponsiveContainer',
      'LineChart',
      'Line',
      'BarChart',
      'Bar',
      'PieChart',
      'Pie',
      'Cell',
      'XAxis',
      'YAxis',
      'CartesianGrid',
      'Tooltip',
      'Legend'
    ] as const) {
      expect(recharts[name], name).toBeTruthy();
    }
  });

  it('複数回呼んでも読み込みは1回にまとめる', async () => {
    // 同じページに複数のチャートが並ぶので、各コンポーネントが素直に呼ぶ形にしたい。
    // dedup していないと同じ chunk の解決待ちが積み上がる
    const a = loadRecharts();
    const b = loadRecharts();
    expect(a).toBe(b);
    await a;
    // 解決後の呼び出しも同じ Promise を返す
    expect(loadRecharts()).toBe(a);
  });

  it('リセットすると次回は読み直す', async () => {
    const first = loadRecharts();
    await first;
    resetRechartsForTest();
    expect(loadRecharts()).not.toBe(first);
  });
});
