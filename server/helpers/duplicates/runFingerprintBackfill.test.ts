import { describe, it, expect } from 'vitest';
import { BACKFILL_CONCURRENCY, runFingerprintBackfill } from './runFingerprintBackfill';
import type { BackfillTarget } from './backfillTargets';
import type { TaskContext, TaskStep } from '../backgroundTasks/taskTypes';

/** ctx への報告を記録するだけの足場 */
function fakeContext(): TaskContext & {
  steps: TaskStep[];
  advanced: string[];
  failures: { title: string; reason: string }[];
  details: (string | null)[];
  canceled: boolean;
} {
  const state = {
    steps: [] as TaskStep[],
    advanced: [] as string[],
    failures: [] as { title: string; reason: string }[],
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
    countUp() {
      // このテストでは内訳の呼び出しを検証しないため何もしない
    },
    recordRecent() {
      // このテストでは直近の記録の呼び出しを検証しないため何もしない
    },
    isCanceled() {
      return this.canceled;
    }
  };
}

const target = (id: number, kind: BackfillTarget['kind']): BackfillTarget => ({
  id,
  title: `作品${id}`,
  kind
});

const tick = (): Promise<void> => new Promise((r) => setTimeout(r, 0));

describe('runFingerprintBackfill', () => {
  it('全件を処理して件数を要約に返す', async () => {
    const ctx = fakeContext();
    const seen: number[] = [];
    const summary = await runFingerprintBackfill(
      ctx,
      [target(1, 'image'), target(2, 'image')],
      async (t) => {
        seen.push(t.id);
      }
    );

    expect(seen.sort()).toEqual([1, 2]);
    expect(summary).toBe('2 件のハッシュを計算しました');
    expect(ctx.advanced).toEqual(['image', 'image']);
  });

  it('種別ごとの内訳を先に宣言する', async () => {
    const ctx = fakeContext();
    await runFingerprintBackfill(
      ctx,
      [target(1, 'image'), target(2, 'video'), target(3, 'video')],
      async () => {}
    );

    expect(ctx.steps).toEqual([
      { key: 'image', label: '画像・漫画・CG集・PDF', done: 0, total: 1 },
      { key: 'video', label: '動画', done: 0, total: 2 }
    ]);
  });

  it('対象の無い種別は内訳に出さない', async () => {
    const ctx = fakeContext();
    await runFingerprintBackfill(ctx, [target(1, 'audio')], async () => {});
    expect(ctx.steps.map((s) => s.key)).toEqual(['audio']);
  });

  // 安い種別を先に終わらせると、早い段階で重複候補が出始める
  it('安い種別から順に、種別をまたいで混ぜずに処理する', async () => {
    const ctx = fakeContext();
    const order: string[] = [];
    await runFingerprintBackfill(
      ctx,
      [target(1, 'video'), target(2, 'image'), target(3, 'audio')],
      async (t) => {
        await tick();
        order.push(t.kind);
      }
    );
    expect(order).toEqual(['image', 'audio', 'video']);
  });

  it('種別ごとの並列度を超えて同時に走らせない', async () => {
    const ctx = fakeContext();
    let inFlight = 0;
    let peak = 0;
    const many = Array.from({ length: 12 }, (_, i) => target(i, 'image'));

    await runFingerprintBackfill(ctx, many, async () => {
      inFlight++;
      peak = Math.max(peak, inFlight);
      await tick();
      inFlight--;
    });

    expect(peak).toBe(BACKFILL_CONCURRENCY.image);
  });

  // 壊れたファイル 1 本で数千件が止まる方が痛い
  it('1 件失敗しても続行し、作品名と理由を記録する', async () => {
    const ctx = fakeContext();
    const summary = await runFingerprintBackfill(
      ctx,
      [target(1, 'image'), target(2, 'image'), target(3, 'image')],
      async (t) => {
        if (t.id === 2) throw new Error('読み取れません');
      }
    );

    expect(ctx.failures).toEqual([{ title: '作品2', reason: '読み取れません' }]);
    expect(summary).toBe('2 件のハッシュを計算しました / 1 件失敗');
  });

  // 失敗も「処理を終えた」に数える。数えないとバーが最後まで届かず、
  // 終わっているのに止まっているように見える（失敗は件数と一覧で別に示す）
  it('失敗した件も進捗としては進める', async () => {
    const ctx = fakeContext();
    await runFingerprintBackfill(ctx, [target(1, 'image'), target(2, 'image')], async (t) => {
      if (t.id === 1) throw new Error('だめ');
    });
    expect(ctx.advanced).toEqual(['image', 'image']);
  });

  it('中断されたら残りを処理しない', async () => {
    const ctx = fakeContext();
    const seen: number[] = [];
    const many = Array.from({ length: 20 }, (_, i) => target(i, 'image'));

    const summary = await runFingerprintBackfill(ctx, many, async (t) => {
      seen.push(t.id);
      await tick();
      ctx.canceled = true;
    });

    expect(seen.length).toBeLessThan(many.length);
    expect(summary).toMatch(/^中断しました（/);
  });

  it('中断されたら後続の種別にも入らない', async () => {
    const ctx = fakeContext();
    const kinds: string[] = [];
    await runFingerprintBackfill(ctx, [target(1, 'image'), target(2, 'video')], async (t) => {
      kinds.push(t.kind);
      ctx.canceled = true;
    });
    expect(kinds).toEqual(['image']);
  });

  it('始める前から中断されていれば 1 件も処理しない', async () => {
    const ctx = fakeContext();
    ctx.canceled = true;
    const seen: number[] = [];
    await runFingerprintBackfill(ctx, [target(1, 'image')], async (t) => {
      seen.push(t.id);
    });
    expect(seen).toEqual([]);
  });

  it('今なにを処理しているかを報告する', async () => {
    const ctx = fakeContext();
    await runFingerprintBackfill(ctx, [target(7, 'image')], async () => {});
    expect(ctx.details).toContain('作品7');
  });

  it('対象が無ければ何もせず要約だけ返す', async () => {
    const ctx = fakeContext();
    const summary = await runFingerprintBackfill(ctx, [], async () => {
      throw new Error('呼ばれてはいけない');
    });
    expect(summary).toBe('計算する作品がありませんでした');
    expect(ctx.steps).toEqual([]);
  });
});
