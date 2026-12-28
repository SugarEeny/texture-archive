import type { TaskStep } from './taskTypes';

/**
 * 残り時間の推定。
 *
 * 種別ごとに 1 件あたりのコストが桁で違う（指紋なら画像 30ms・動画 4.5 秒）ので、
 * 全体の平均からは出せない。内訳ごとに「1 件あたり × 残件数 ÷ 並列度」を足す。
 *
 * 根拠が足りないときは **null を返して何も出さない**。外れた残り時間は
 * 何も出さないより悪い（「あと 2 分」が 20 分になると人は待つのをやめる）。
 */

/** 実測平均へ切り替えるのに要る件数。少なすぎると 1 件の外れ値に引きずられる */
export const MIN_SAMPLES_FOR_MEASURED = 3;

/** 内訳ごとの想定コスト。走り始める前に分かっている値 */
export interface StepCost {
  /** 実測が溜まるまでの 1 件あたりミリ秒 */
  priorMs: number;
  /** 同時に処理する数。残り時間はこれで割る */
  concurrency: number;
}

/** 内訳ごとの実測。完了のたびに積む */
export interface StepSample {
  count: number;
  totalMs: number;
}

export function estimateRemainingMs(
  steps: readonly TaskStep[],
  costs: ReadonlyMap<string, StepCost>,
  samples: ReadonlyMap<string, StepSample>
): number | null {
  if (steps.length === 0) return null;

  let total = 0;
  for (const step of steps) {
    // done が total を超えることは無いはずだが、超えても負の見積もりを出さない
    const remaining = Math.max(0, step.total - step.done);
    if (remaining === 0) continue;

    const cost = costs.get(step.key);
    // 残っているのにコストが分からない内訳がある = 全体の見積もりが立たない
    if (cost === undefined) return null;

    const sample = samples.get(step.key);
    const perItemMs =
      sample !== undefined && sample.count >= MIN_SAMPLES_FOR_MEASURED
        ? sample.totalMs / sample.count
        : cost.priorMs;

    total += (remaining * perItemMs) / Math.max(1, cost.concurrency);
  }
  return Math.round(total);
}
