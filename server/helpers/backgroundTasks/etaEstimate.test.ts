import { describe, it, expect } from 'vitest';
import { estimateRemainingMs, MIN_SAMPLES_FOR_MEASURED, type StepCost } from './etaEstimate';
import type { TaskStep } from './taskTypes';

const step = (key: string, done: number, total: number): TaskStep => ({
  key,
  label: key,
  done,
  total
});
const costs = (entries: Record<string, StepCost>): Map<string, StepCost> =>
  new Map(Object.entries(entries));

describe('estimateRemainingMs', () => {
  it('実測が無いうちは事前定数で見積もる', () => {
    // 残り 180 件 × 4500ms ÷ 2 並列 = 405,000ms
    const got = estimateRemainingMs(
      [step('video', 0, 180)],
      costs({ video: { priorMs: 4500, concurrency: 2 } }),
      new Map()
    );
    expect(got).toBe(405_000);
  });

  it('実測が溜まったらその平均に切り替える', () => {
    // 平均 5000ms（20,000 / 4 件）→ 残り 100 件 × 5000 ÷ 2 = 250,000ms
    const got = estimateRemainingMs(
      [step('video', 80, 180)],
      costs({ video: { priorMs: 4500, concurrency: 2 } }),
      new Map([['video', { count: 4, totalMs: 20_000 }]])
    );
    expect(got).toBe(250_000);
  });

  it('実測が少ないうちは事前定数のままにする', () => {
    const samples = new Map([['video', { count: MIN_SAMPLES_FOR_MEASURED - 1, totalMs: 60_000 }]]);
    // 実測平均は 30,000ms だが件数が足りないので prior の 4500ms を使う
    const got = estimateRemainingMs(
      [step('video', 0, 10)],
      costs({ video: { priorMs: 4500, concurrency: 1 } }),
      samples
    );
    expect(got).toBe(45_000);
  });

  it('複数の内訳を足し合わせる', () => {
    // 画像 300 × 30 ÷ 4 = 2,250 / 音声 10 × 500 ÷ 2 = 2,500 → 4,750
    const got = estimateRemainingMs(
      [step('image', 700, 1000), step('audio', 0, 10)],
      costs({
        image: { priorMs: 30, concurrency: 4 },
        audio: { priorMs: 500, concurrency: 2 }
      }),
      new Map()
    );
    expect(got).toBe(4_750);
  });

  it('残りが無ければ 0 を返す', () => {
    const got = estimateRemainingMs(
      [step('image', 1000, 1000)],
      costs({ image: { priorMs: 30, concurrency: 4 } }),
      new Map()
    );
    expect(got).toBe(0);
  });

  it('終わった内訳のコストが分からなくても残りが無ければ 0 を返す', () => {
    const got = estimateRemainingMs([step('unknown', 5, 5)], costs({}), new Map());
    expect(got).toBe(0);
  });

  it('コストの分からない内訳が残っていたら null を返す（当てずっぽうを出さない）', () => {
    const got = estimateRemainingMs(
      [step('image', 0, 100), step('unknown', 0, 1)],
      costs({ image: { priorMs: 30, concurrency: 4 } }),
      new Map()
    );
    expect(got).toBeNull();
  });

  it('内訳がまだ宣言されていなければ null を返す', () => {
    expect(estimateRemainingMs([], costs({}), new Map())).toBeNull();
  });

  it('件数の食い違い（done が total を超える）で負の見積もりを出さない', () => {
    const got = estimateRemainingMs(
      [step('image', 120, 100)],
      costs({ image: { priorMs: 30, concurrency: 4 } }),
      new Map()
    );
    expect(got).toBe(0);
  });
});
