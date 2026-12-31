import { describe, it, expect } from 'vitest';
import {
  DIFF_GROUP_SCAN_CONCURRENCY,
  runDiffGroupScan,
  type DiffGroupScanOutcome
} from './runDiffGroupScan';
import type { DiffGroupScanCandidate } from './diffGroupTargets';
import type { TaskContext, TaskStep } from '../backgroundTasks/taskTypes';

/** ctx への報告を記録するだけの足場 */
function fakeContext(): TaskContext & {
  steps: TaskStep[];
  advanced: string[];
  failures: { title: string; reason: string }[];
  details: (string | null)[];
  counters: { key: string; label: string }[];
  recents: { title: string; detail: string }[];
  canceled: boolean;
} {
  const state = {
    steps: [] as TaskStep[],
    advanced: [] as string[],
    failures: [] as { title: string; reason: string }[],
    details: [] as (string | null)[],
    counters: [] as { key: string; label: string }[],
    recents: [] as { title: string; detail: string }[],
    canceled: false
  };
  return {
    ...state,
    setSteps(steps) {
      this.steps = steps;
    },
    setDetail(detail) {
      this.details.push(detail);
    },
    advance(stepKey) {
      this.advanced.push(stepKey);
    },
    recordFailure(title, reason) {
      this.failures.push({ title, reason });
    },
    countUp(key, label) {
      this.counters.push({ key, label });
    },
    recordRecent(title, detail) {
      this.recents.push({ title, detail });
    },
    isCanceled() {
      return this.canceled;
    }
  };
}

const target = (rootId: number, title = `作品${rootId}`): DiffGroupScanCandidate => ({
  rootId,
  title,
  edited: false,
  memberCount: 1
});

const outcome = (groups: number, truncated = false): DiffGroupScanOutcome => ({
  groups,
  truncated
});

describe('runDiffGroupScan', () => {
  it('対象が無ければ何もせず要約だけ返す', async () => {
    const ctx = fakeContext();
    const summary = await runDiffGroupScan(ctx, [], async () => {
      throw new Error('呼ばれてはいけない');
    });

    expect(summary).toBe('スキャンする家族はありません');
    expect(ctx.steps).toEqual([{ key: 'family', label: '家族', done: 0, total: 0 }]);
  });

  it('全件を処理して件数を要約に返す', async () => {
    const ctx = fakeContext();
    const seen: number[] = [];
    const summary = await runDiffGroupScan(ctx, [target(1), target(2), target(3)], async (t) => {
      seen.push(t.rootId);
      return outcome(2);
    });

    expect(seen.sort()).toEqual([1, 2, 3]);
    expect(ctx.advanced).toEqual(['family', 'family', 'family']);
    expect(summary).toBe('3 家族をスキャン（6 組）');
  });

  it('内訳を先に宣言する', async () => {
    const ctx = fakeContext();
    await runDiffGroupScan(ctx, [target(1), target(2)], async () => outcome(0));
    expect(ctx.steps).toEqual([{ key: 'family', label: '家族', done: 0, total: 2 }]);
  });

  // 壊れた 1 家族で残りを止める方が痛い
  it('1 件失敗しても続行し、作品名と理由を記録する。進捗も進める', async () => {
    const ctx = fakeContext();
    const summary = await runDiffGroupScan(ctx, [target(1), target(2), target(3)], async (t) => {
      if (t.rootId === 2) throw new Error('壊れています');
      return outcome(1);
    });

    expect(ctx.failures).toEqual([{ title: '作品2', reason: '壊れています' }]);
    expect(ctx.advanced).toEqual(['family', 'family', 'family']);
    expect(summary).toBe('3 家族をスキャン（2 組）、失敗 1');
  });

  it('中断されたら残りの doOne を呼ばない', async () => {
    const ctx = fakeContext();
    const seen: number[] = [];
    const summary = await runDiffGroupScan(ctx, [target(1), target(2), target(3)], async (t) => {
      seen.push(t.rootId);
      // 2 件処理し終えた時点で中断を立てる
      if (seen.length === 2) ctx.canceled = true;
      return outcome(0);
    });

    expect(seen).toEqual([1, 2]);
    expect(ctx.advanced).toEqual(['family', 'family']);
    expect(summary).toContain('中断');
  });

  it('truncated な結果は countUp され、recordRecent に組数を残す', async () => {
    const ctx = fakeContext();
    await runDiffGroupScan(ctx, [target(1)], async () => outcome(3, true));

    expect(ctx.counters).toEqual([{ key: 'truncated', label: '一部だけ調べた' }]);
    expect(ctx.recents).toEqual([{ title: '作品1', detail: '3 組' }]);
  });

  it('並列は最大 2 を超えない（未解決の件数を状態で確かめる）', async () => {
    const ctx = fakeContext();
    const targets = [target(1), target(2), target(3), target(4)];
    const pending: Array<(v: DiffGroupScanOutcome) => void> = [];
    let concurrent = 0;
    let maxConcurrent = 0;

    const summaryPromise = runDiffGroupScan(ctx, targets, () => {
      concurrent++;
      maxConcurrent = Math.max(maxConcurrent, concurrent);
      return new Promise<DiffGroupScanOutcome>((resolve) => {
        pending.push((v) => {
          concurrent--;
          resolve(v);
        });
      });
    });

    await Promise.resolve();
    await Promise.resolve();
    // ワーカープールが最初の2件だけを同時に呼んでいる（3・4件目はまだ）
    expect(pending.length).toBe(2);
    expect(concurrent).toBe(2);

    pending.shift()!(outcome(0));
    await Promise.resolve();
    await Promise.resolve();
    // 1 件終わって次の 1 件が始まった。2 を超えない
    expect(pending.length).toBe(2);
    expect(concurrent).toBeLessThanOrEqual(2);

    while (pending.length > 0) {
      pending.shift()!(outcome(0));
      await Promise.resolve();
      await Promise.resolve();
    }

    await summaryPromise;
    expect(maxConcurrent).toBe(DIFF_GROUP_SCAN_CONCURRENCY);
  });

  it('今なにを処理しているかを報告する', async () => {
    const ctx = fakeContext();
    await runDiffGroupScan(ctx, [target(7, '作品7')], async () => outcome(0));
    expect(ctx.details).toContain('作品7');
  });
});
