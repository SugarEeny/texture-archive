import { describe, it, expect } from 'vitest';
import { HttpError } from '../HttpError';
import { BackgroundTaskRegistry, MAX_RECORDED_FAILURES } from './taskRegistry';
import type { TaskContext } from './taskTypes';

/** run 側を手で進めるための足場。テストが完了のタイミングを握る */
function deferred(): {
  promise: Promise<string>;
  resolve: (v: string) => void;
  reject: (e: Error) => void;
} {
  let resolve!: (v: string) => void;
  let reject!: (e: Error) => void;
  const promise = new Promise<string>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

/** run に渡された ctx を掴んで返す */
function startCapturing(
  registry: BackgroundTaskRegistry,
  id = 'demo'
): { ctx: TaskContext; done: (summary: string) => void; fail: (e: Error) => void } {
  const d = deferred();
  let captured!: TaskContext;
  registry.start({ id, label: 'デモ' }, (ctx) => {
    captured = ctx;
    return d.promise;
  });
  return { ctx: captured, done: d.resolve, fail: d.reject };
}

/** マイクロタスクを 1 周させて run の後始末を反映させる */
const flush = (): Promise<void> => new Promise((r) => setImmediate(r));

describe('BackgroundTaskRegistry', () => {
  it('開始すると running として一覧に出る', () => {
    const registry = new BackgroundTaskRegistry();
    const snapshot = registry.start({ id: 'demo', label: 'デモ' }, () => new Promise(() => {}));

    expect(snapshot.status).toBe('running');
    expect(snapshot.finishedAt).toBeNull();
    expect(registry.list().map((t) => t.id)).toEqual(['demo']);
  });

  it('同じ種類が走っている間は二重に開始できない', () => {
    const registry = new BackgroundTaskRegistry();
    registry.start({ id: 'demo', label: 'デモ' }, () => new Promise(() => {}));

    expect(() => registry.start({ id: 'demo', label: 'デモ' }, async () => '')).toThrow(HttpError);
    expect(registry.list()).toHaveLength(1);
  });

  it('別の種類は同時に開始できる', () => {
    const registry = new BackgroundTaskRegistry();
    registry.start({ id: 'a', label: 'A' }, () => new Promise(() => {}));
    registry.start({ id: 'b', label: 'B' }, () => new Promise(() => {}));

    expect(
      registry
        .list()
        .map((t) => t.id)
        .sort()
    ).toEqual(['a', 'b']);
  });

  it('終わった種類は開始し直せる（前の結果は置き換わる）', async () => {
    const registry = new BackgroundTaskRegistry();
    const first = startCapturing(registry);
    first.done('1 回目');
    await flush();

    registry.start({ id: 'demo', label: 'デモ' }, () => new Promise(() => {}));
    const list = registry.list();
    expect(list).toHaveLength(1);
    expect(list[0].status).toBe('running');
    expect(list[0].summary).toBeNull();
  });

  it('完了すると succeeded になり要約が残る', async () => {
    const registry = new BackgroundTaskRegistry();
    const task = startCapturing(registry);
    task.done('809 件完了');
    await flush();

    const got = registry.get('demo');
    expect(got?.status).toBe('succeeded');
    expect(got?.summary).toBe('809 件完了');
    expect(got?.finishedAt).not.toBeNull();
  });

  it('run が例外を投げたら failed になり理由が残る', async () => {
    const registry = new BackgroundTaskRegistry();
    const task = startCapturing(registry);
    task.fail(new Error('DB が壊れています'));
    await flush();

    const got = registry.get('demo');
    expect(got?.status).toBe('failed');
    expect(got?.summary).toBe('DB が壊れています');
  });

  it('進捗の報告が done と内訳に反映される', () => {
    const registry = new BackgroundTaskRegistry();
    const task = startCapturing(registry);

    task.ctx.setSteps([
      { key: 'image', label: '画像', done: 0, total: 2 },
      { key: 'video', label: '動画', done: 0, total: 1 }
    ]);
    task.ctx.setDetail('作品A');
    task.ctx.advance('image', 30);

    const got = registry.get('demo');
    expect(got?.total).toBe(3);
    expect(got?.done).toBe(1);
    expect(got?.detail).toBe('作品A');
    expect(got?.steps.find((s) => s.key === 'image')?.done).toBe(1);
    expect(got?.steps.find((s) => s.key === 'video')?.done).toBe(0);
  });

  it('失敗した作品を記録し、上限を超えた分は件数だけ残す', () => {
    const registry = new BackgroundTaskRegistry();
    const task = startCapturing(registry);

    const overflow = MAX_RECORDED_FAILURES + 5;
    for (let i = 0; i < overflow; i++) task.ctx.recordFailure(`作品${i}`, '読み取れません');

    const got = registry.get('demo');
    expect(got?.failures).toHaveLength(MAX_RECORDED_FAILURES);
    expect(got?.failureCount).toBe(overflow);
    // 先に起きたものを残す（後から来た大量の失敗で最初の手がかりを押し流さない）
    expect(got?.failures[0].title).toBe('作品0');
  });

  it('中断を要求すると run 側から見え、終わったら canceled になる', async () => {
    const registry = new BackgroundTaskRegistry();
    const task = startCapturing(registry);

    expect(task.ctx.isCanceled()).toBe(false);
    expect(registry.cancel('demo')).toBe(true);
    expect(task.ctx.isCanceled()).toBe(true);
    // 要求しただけではまだ走っている（進行中の 1 件を終えてから止まる）
    expect(registry.get('demo')?.status).toBe('running');

    task.done('120 件で中断');
    await flush();
    expect(registry.get('demo')?.status).toBe('canceled');
    expect(registry.get('demo')?.summary).toBe('120 件で中断');
  });

  it('走っていない種類の中断要求は false を返す', () => {
    const registry = new BackgroundTaskRegistry();
    expect(registry.cancel('demo')).toBe(false);
  });

  it('残り時間はコストの宣言があるときだけ出す', () => {
    const registry = new BackgroundTaskRegistry();
    const withCost = new BackgroundTaskRegistry();
    startCapturing(registry).ctx.setSteps([{ key: 'video', label: '動画', done: 0, total: 10 }]);
    expect(registry.get('demo')?.etaMs).toBeNull();

    let ctx!: TaskContext;
    withCost.start(
      {
        id: 'demo',
        label: 'デモ',
        costs: new Map([['video', { priorMs: 4500, concurrency: 2 }]])
      },
      (c) => {
        ctx = c;
        return new Promise(() => {});
      }
    );
    ctx.setSteps([{ key: 'video', label: '動画', done: 0, total: 10 }]);
    expect(withCost.get('demo')?.etaMs).toBe(22_500);
  });

  it('終わったタスクだけ破棄できる', async () => {
    const registry = new BackgroundTaskRegistry();
    const task = startCapturing(registry);

    expect(registry.dismiss('demo')).toBe(false);
    expect(registry.list()).toHaveLength(1);

    task.done('完了');
    await flush();
    expect(registry.dismiss('demo')).toBe(true);
    expect(registry.list()).toHaveLength(0);
  });

  it('内訳は key ごとに数え、label は最後に渡した値になる', () => {
    const registry = new BackgroundTaskRegistry();
    const task = startCapturing(registry);

    task.ctx.countUp('skip:重複', 'スキップ: 重複');
    task.ctx.countUp('skip:重複', 'スキップ: 重複');
    task.ctx.countUp('skip:形式不明', 'スキップ: 形式不明');
    task.ctx.countUp('skip:重複', 'スキップ: 重複（更新後）');

    const got = registry.get('demo');
    expect(got?.counters).toEqual([
      { key: 'skip:重複', label: 'スキップ: 重複（更新後）', count: 3 },
      { key: 'skip:形式不明', label: 'スキップ: 形式不明', count: 1 }
    ]);
  });

  it('直近の記録は新しい順で、11 件目を足すと最古が落ちる', () => {
    const registry = new BackgroundTaskRegistry();
    const task = startCapturing(registry);

    for (let i = 0; i < 11; i++) task.ctx.recordRecent(`作品${i}`, '適用しました');

    const got = registry.get('demo');
    expect(got?.recent).toHaveLength(10);
    expect(got?.recent[0].title).toBe('作品10');
    expect(got?.recent.at(-1)?.title).toBe('作品1');
  });

  it('終了後の snapshot にも内訳と直近の記録が残る', async () => {
    const registry = new BackgroundTaskRegistry();
    const task = startCapturing(registry);
    task.ctx.countUp('skip:重複', 'スキップ: 重複');
    task.ctx.recordRecent('作品A', '適用しました');

    task.done('完了');
    await flush();

    const got = registry.get('demo');
    expect(got?.status).toBe('succeeded');
    expect(got?.counters).toEqual([{ key: 'skip:重複', label: 'スキップ: 重複', count: 1 }]);
    expect(got?.recent).toEqual([{ title: '作品A', detail: '適用しました' }]);
  });

  it('何も呼ばなければ counters/recent は空配列', () => {
    const registry = new BackgroundTaskRegistry();
    startCapturing(registry);

    const got = registry.get('demo');
    expect(got?.counters).toEqual([]);
    expect(got?.recent).toEqual([]);
  });

  it('スナップショットは複製で、後から書き換えても内部状態に影響しない', () => {
    const registry = new BackgroundTaskRegistry();
    const task = startCapturing(registry);
    task.ctx.setSteps([{ key: 'image', label: '画像', done: 0, total: 5 }]);

    const snapshot = registry.get('demo');
    snapshot!.steps[0].done = 999;
    snapshot!.failures.push({ title: 'にせもの', reason: 'にせもの' });

    expect(registry.get('demo')?.steps[0].done).toBe(0);
    expect(registry.get('demo')?.failures).toHaveLength(0);
  });
});
