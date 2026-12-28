import { describe, it, expect } from 'vitest';
import { CONSECUTIVE_WRITE_FAILURE_LIMIT, runComicInfoBulkWrite } from './runComicInfoBulkWrite';
import type { BulkWriteTarget } from './bulkWriteTargets';
import type { ApplyComicInfoWriteResult } from './applyComicInfoWrite';
import type { TaskContext, TaskStep } from '../backgroundTasks/taskTypes';

/** ctx への報告を記録するだけの足場（runFingerprintBackfill.test.ts と同じ流儀） */
function fakeContext(): TaskContext & {
  steps: TaskStep[];
  advanced: string[];
  failures: { title: string; reason: string }[];
  counters: { key: string; label: string }[];
  recent: { title: string; detail: string }[];
  details: (string | null)[];
  canceled: boolean;
} {
  const state = {
    steps: [] as TaskStep[],
    advanced: [] as string[],
    failures: [] as { title: string; reason: string }[],
    counters: [] as { key: string; label: string }[],
    recent: [] as { title: string; detail: string }[],
    details: [] as (string | null)[],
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
      this.recent.unshift({ title, detail });
    },
    isCanceled() {
      return this.canceled;
    }
  };
}

const target = (id: number, step: BulkWriteTarget['step'] = 'new'): BulkWriteTarget => ({
  id,
  title: `作品${id}`,
  step
});

const written: ApplyComicInfoWriteResult = {
  ok: true,
  status: 'written',
  writtenHash: 'h',
  writtenAt: new Date(),
  fileSize: 1,
  existingBefore: 'none'
};
const upToDate: ApplyComicInfoWriteResult = { ok: true, status: 'skipped-up-to-date' };
const foreign: ApplyComicInfoWriteResult = { ok: true, status: 'skipped-foreign' };
const gone: ApplyComicInfoWriteResult = { ok: false, reason: 'not-found' };
const writeFailed: ApplyComicInfoWriteResult = {
  ok: false,
  reason: 'write-failed',
  message: 'ディスクがいっぱいです'
};

describe('runComicInfoBulkWrite', () => {
  it('step ごとの内訳を先に宣言する', async () => {
    const ctx = fakeContext();
    await runComicInfoBulkWrite(
      ctx,
      [target(1, 'new'), target(2, 'recheck'), target(3, 'recheck')],
      async () => written
    );
    expect(ctx.steps).toEqual([
      { key: 'new', label: '未書き込みの cbz', done: 0, total: 1 },
      { key: 'recheck', label: '書き込み済みの見直し', done: 0, total: 2 }
    ]);
  });

  it('対象の無い step は内訳に出さない', async () => {
    const ctx = fakeContext();
    await runComicInfoBulkWrite(ctx, [target(1, 'recheck')], async () => upToDate);
    expect(ctx.steps.map((s) => s.key)).toEqual(['recheck']);
  });

  it('対象を順に 1 件ずつ処理する', async () => {
    const ctx = fakeContext();
    const seen: number[] = [];
    await runComicInfoBulkWrite(ctx, [target(1), target(2), target(3)], async (t) => {
      seen.push(t.id);
      return written;
    });
    expect(seen).toEqual([1, 2, 3]);
    expect(ctx.advanced).toEqual(['new', 'new', 'new']);
  });

  it('counters / recent を outcome ごとに積む', async () => {
    const ctx = fakeContext();
    const results: ApplyComicInfoWriteResult[] = [written, upToDate, foreign];
    let i = 0;
    await runComicInfoBulkWrite(ctx, [target(1), target(2), target(3)], async () => results[i++]);

    expect(ctx.counters).toEqual([
      { key: 'written', label: '書き込み' },
      { key: 'skip:up-to-date', label: '最新のまま' },
      { key: 'skip:foreign', label: '他ツール製（スキップ）' }
    ]);
    expect(ctx.recent).toEqual([
      { title: '作品3', detail: '他ツール製（スキップ）' },
      { title: '作品2', detail: '最新のまま' },
      { title: '作品1', detail: '書き込み' }
    ]);
  });

  it('failed は理由付きで recordFailure する', async () => {
    const ctx = fakeContext();
    await runComicInfoBulkWrite(ctx, [target(1)], async () => gone);
    // not-found は skip:gone（failed ではない）なので記録されない
    expect(ctx.failures).toEqual([]);

    const ctx2 = fakeContext();
    await runComicInfoBulkWrite(ctx2, [target(1)], async () => ({
      ok: false,
      reason: 'no-pages'
    }));
    expect(ctx2.failures).toEqual([{ title: '作品1', reason: 'ページがありません' }]);
  });

  it('writeOne が throw しても続行し、failed として記録する', async () => {
    const ctx = fakeContext();
    const seen: number[] = [];
    const summary = await runComicInfoBulkWrite(ctx, [target(1), target(2)], async (t) => {
      seen.push(t.id);
      if (t.id === 1) throw new Error('壊れています');
      return written;
    });
    expect(seen).toEqual([1, 2]);
    expect(ctx.failures).toEqual([{ title: '作品1', reason: '壊れています' }]);
    expect(summary).toBe('1 件書き込み / 1 件失敗');
  });

  it(`write-failed が連続 ${CONSECUTIVE_WRITE_FAILURE_LIMIT} 件続くと中止する（以降は呼ばれない）`, async () => {
    const ctx = fakeContext();
    const seen: number[] = [];
    const many = Array.from({ length: 10 }, (_, i) => target(i + 1));

    await expect(
      runComicInfoBulkWrite(ctx, many, async (t) => {
        seen.push(t.id);
        return writeFailed;
      })
    ).rejects.toThrow(
      '書き込みに5件連続で失敗したため中止しました（ディスクの空き容量や権限を確認してください）'
    );
    expect(seen).toEqual([1, 2, 3, 4, 5]);
  });

  it('連続失敗の間に成功が挟まればリセットされ、中止しない', async () => {
    const ctx = fakeContext();
    // write-failed x4, written, write-failed x4 = 連続は最大 4
    const outcomes = [
      writeFailed,
      writeFailed,
      writeFailed,
      writeFailed,
      written,
      writeFailed,
      writeFailed,
      writeFailed,
      writeFailed
    ];
    let i = 0;
    const summary = await runComicInfoBulkWrite(
      ctx,
      outcomes.map((_, idx) => target(idx + 1)),
      async () => outcomes[i++]
    );
    expect(summary).toBe('1 件書き込み / 8 件失敗');
  });

  it('中断は次の 1 件を始める前に降りる（進行中の 1 件は完遂する）', async () => {
    const ctx = fakeContext();
    const seen: number[] = [];
    const many = Array.from({ length: 10 }, (_, i) => target(i + 1));

    const summary = await runComicInfoBulkWrite(ctx, many, async (t) => {
      seen.push(t.id);
      ctx.canceled = true;
      return written;
    });

    expect(seen).toEqual([1]);
    expect(summary).toBe('中断しました（1 件書き込み / 未処理 9 件）');
  });

  it('要約: 正常終了は counters から組み、0 件の項目は省く', async () => {
    const ctx = fakeContext();
    const results = [written, written, upToDate, foreign];
    let i = 0;
    const summary = await runComicInfoBulkWrite(
      ctx,
      results.map((_, idx) => target(idx + 1)),
      async () => results[i++]
    );
    expect(summary).toBe('2 件書き込み / 1 件最新のまま / 1 件他ツール製（スキップ）');
  });

  it('対象が 0 件なら要約のみ返し、writeOne は呼ばれない', async () => {
    const ctx = fakeContext();
    const summary = await runComicInfoBulkWrite(ctx, [], async () => {
      throw new Error('呼ばれてはいけない');
    });
    expect(summary).toBe('対象の cbz はありません');
    expect(ctx.steps).toEqual([]);
  });

  it('始める前から中断されていれば 1 件も処理しない', async () => {
    const ctx = fakeContext();
    ctx.canceled = true;
    const seen: number[] = [];
    const summary = await runComicInfoBulkWrite(ctx, [target(1)], async (t) => {
      seen.push(t.id);
      return written;
    });
    expect(seen).toEqual([]);
    expect(summary).toBe('中断しました（未処理 1 件）');
  });

  it('今なにを処理しているかを報告する', async () => {
    const ctx = fakeContext();
    await runComicInfoBulkWrite(ctx, [target(7)], async () => written);
    expect(ctx.details).toContain('作品7');
  });
});
