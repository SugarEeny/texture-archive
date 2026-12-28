import { describe, it, expect } from 'vitest';
import { runWithConcurrency } from './runWithConcurrency';

/** activeCount を増減させながら、外部から resolve できるタスクを作る（実タイマーを使わずに
 * ワーカープールの同時実行数をピン留めして観測するため） */
function makeControlledTask() {
  let active = 0;
  let peak = 0;
  const resolvers: Array<() => void> = [];

  const task = async (item: number): Promise<number> => {
    active += 1;
    peak = Math.max(peak, active);
    await new Promise<void>((resolve) => {
      resolvers.push(() => {
        active -= 1;
        resolve();
      });
    });
    return item;
  };

  function resolveAll() {
    while (resolvers.length > 0) resolvers.shift()?.();
  }

  /** 呼ばれた順に積んだ resolver を逆順（後発から先）に解決する */
  function resolveReverse() {
    while (resolvers.length > 0) resolvers.pop()?.();
  }

  return { task, resolveAll, resolveReverse, peak: () => peak, active: () => active };
}

/** items.length > limit のとき、次のワークが await の先（マイクロタスク）で始まるため、
 * 1 回の resolveAll では波（wave）が 1 つしか進まない。settle するまで
 * resolveAll → マイクロタスク flush を繰り返す */
async function drainUntilSettled(promise: Promise<unknown>, resolveAll: () => void): Promise<void> {
  let settled = false;
  void promise.finally(() => {
    settled = true;
  });
  while (!settled) {
    resolveAll();
    await Promise.resolve();
  }
}

describe('runWithConcurrency', () => {
  it('全件が 1 度ずつ走る', async () => {
    const calls: number[] = [];
    const results = await runWithConcurrency([1, 2, 3], 2, async (item) => {
      calls.push(item);
      return item * 10;
    });
    expect(calls.sort()).toEqual([1, 2, 3]);
    expect(results).toHaveLength(3);
  });

  it('同時に走る数が上限を超えない', async () => {
    const ctrl = makeControlledTask();
    const items = Array.from({ length: 10 }, (_, i) => i);

    const resultPromise = runWithConcurrency(items, 3, ctrl.task);
    // ワーカープールの初期割り当ては同期的に行われるため、await せず即座に確認できる
    expect(ctrl.active()).toBe(3);

    await drainUntilSettled(resultPromise, ctrl.resolveAll);
    await resultPromise;
    expect(ctrl.peak()).toBe(3);
  });

  it('例外は結果に畳まれ、他の要素の実行は続く', async () => {
    const results = await runWithConcurrency([1, 2, 3], 2, async (item) => {
      if (item === 2) throw new Error('boom');
      return item;
    });
    expect(results[0]).toEqual({ item: 1, ok: true, value: 1 });
    expect(results[1].ok).toBe(false);
    expect((results[1] as { ok: false; error: unknown }).error).toBeInstanceOf(Error);
    expect(results[2]).toEqual({ item: 3, ok: true, value: 3 });
  });

  it('結果は入力順（完了順ではない）', async () => {
    const ctrl = makeControlledTask();
    const resultPromise = runWithConcurrency([1, 2, 3], 3, ctrl.task);
    // 3 番目から先に解決させても、結果配列の並びは入力順のまま
    ctrl.resolveReverse();
    const results = await resultPromise;
    expect(results.map((r) => r.item)).toEqual([1, 2, 3]);
  });

  it('空配列なら空の結果を返す', async () => {
    const results = await runWithConcurrency([], 3, async (item: number) => item);
    expect(results).toEqual([]);
  });

  it('limit が件数以上なら全件が同時に走る', async () => {
    const ctrl = makeControlledTask();
    const resultPromise = runWithConcurrency([1, 2, 3], 10, ctrl.task);
    expect(ctrl.active()).toBe(3);
    ctrl.resolveAll();
    await resultPromise;
  });

  it('limit が 1 未満なら 1 に丸められる', async () => {
    const ctrl = makeControlledTask();
    const resultPromise = runWithConcurrency([1, 2, 3], 0, ctrl.task);
    expect(ctrl.active()).toBe(1);
    await drainUntilSettled(resultPromise, ctrl.resolveAll);
    await resultPromise;
  });

  it('onProgress が done=1..total の順で呼ばれる', async () => {
    const progress: number[] = [];
    await runWithConcurrency(
      [1, 2, 3],
      1,
      async (item) => item,
      (done) => progress.push(done)
    );
    expect(progress).toEqual([1, 2, 3]);
  });
});
