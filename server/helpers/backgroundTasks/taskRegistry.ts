import { estimateRemainingMs, type StepCost, type StepSample } from './etaEstimate';
import { HttpError } from '../HttpError';
import { logger } from '../logger';
import type {
  TaskContext,
  TaskCounter,
  TaskFailure,
  TaskRecent,
  TaskSnapshot,
  TaskStatus,
  TaskStep
} from './taskTypes';

/**
 * バックグラウンドで走る長い処理の登録簿。
 *
 * **観測側だけを共通にする。** 一覧・中断・破棄はどのタスクでも同じ形なのでここに集め、
 * 開始はタスクごとの API に残す（引数がタスク固有なため）。新しいタスクを足すときに
 * 触るのは「ここへ 1 件 start する」だけで、ヘッダーの UI は変えなくて済む。
 *
 * 状態はプロセス内にしか無い。サーバを再起動すると消えるが、指紋の走査は
 * 1 件ごとに版が立つ冪等な処理なので、押し直せば続きから走る。
 */

/** 記録しておく失敗の上限。超えた分は failureCount との差で「隠していない」ことを示す */
export const MAX_RECORDED_FAILURES = 20;

/** 直近の記録の保持件数。完了画面に出すのは直近の手がかりだけで十分 */
export const MAX_RECORDED_RECENT = 10;

export interface TaskSpec {
  /** 種類キー。同じ種類は同時に 1 つまで */
  id: string;
  label: string;
  /** 残り時間の推定に使う内訳ごとのコスト。無ければ推定を出さない */
  costs?: ReadonlyMap<string, StepCost>;
}

/** 実処理。戻り値は終了時の要約 1 行 */
export type TaskRunner = (ctx: TaskContext) => Promise<string>;

interface TaskEntry {
  spec: TaskSpec;
  status: TaskStatus;
  steps: TaskStep[];
  detail: string | null;
  startedAt: string;
  finishedAt: string | null;
  failures: TaskFailure[];
  failureCount: number;
  summary: string | null;
  canceled: boolean;
  samples: Map<string, StepSample>;
  /** Map は挿入順を保つ。countUp を呼んだ順のまま出せる */
  counters: Map<string, TaskCounter>;
  /** 新しい順。先頭に unshift し、上限を超えたら末尾を落とす */
  recent: TaskRecent[];
}

export class BackgroundTaskRegistry {
  private entries = new Map<string, TaskEntry>();

  /**
   * タスクを開始する。**run は待たない**（呼び出し元は 202 を返して終わる）。
   * 同じ種類が走っていれば 409。終了済みなら結果を置き換えて開始する。
   */
  start(spec: TaskSpec, run: TaskRunner): TaskSnapshot {
    const existing = this.entries.get(spec.id);
    if (existing?.status === 'running') {
      throw new HttpError(409, `${existing.spec.label}は既に実行中です`);
    }

    const entry: TaskEntry = {
      spec,
      status: 'running',
      steps: [],
      detail: null,
      startedAt: new Date().toISOString(),
      finishedAt: null,
      failures: [],
      failureCount: 0,
      summary: null,
      canceled: false,
      samples: new Map(),
      counters: new Map(),
      recent: []
    };
    this.entries.set(spec.id, entry);

    // 意図的に await しない。完了・失敗はここで entry に書き戻す
    void run(this.makeContext(entry))
      .then((summary) => this.settle(entry, entry.canceled ? 'canceled' : 'succeeded', summary))
      .catch((err: unknown) => {
        const message = err instanceof Error ? err.message : String(err);
        logger.error('background-task', 'Background task failed', { id: spec.id, err });
        this.settle(entry, 'failed', message);
      });

    return toSnapshot(entry);
  }

  list(): TaskSnapshot[] {
    return [...this.entries.values()].map(toSnapshot);
  }

  get(id: string): TaskSnapshot | null {
    const entry = this.entries.get(id);
    return entry === undefined ? null : toSnapshot(entry);
  }

  /**
   * 中断を要求する。**即座には止まらない** — run 側が次の 1 件を始める前に
   * `isCanceled()` を見て自分で降りる（進行中の 1 件は最後までやる）。
   */
  cancel(id: string): boolean {
    const entry = this.entries.get(id);
    if (entry === undefined || entry.status !== 'running') return false;
    entry.canceled = true;
    return true;
  }

  /** 終わったタスクを一覧から消す。走行中は消せない */
  dismiss(id: string): boolean {
    const entry = this.entries.get(id);
    if (entry === undefined || entry.status === 'running') return false;
    this.entries.delete(id);
    return true;
  }

  private makeContext(entry: TaskEntry): TaskContext {
    return {
      setSteps: (steps) => {
        entry.steps = steps.map((s) => ({ ...s }));
      },
      setDetail: (detail) => {
        entry.detail = detail;
      },
      advance: (stepKey, elapsedMs) => {
        const step = entry.steps.find((s) => s.key === stepKey);
        if (step !== undefined) step.done++;
        const sample = entry.samples.get(stepKey) ?? { count: 0, totalMs: 0 };
        entry.samples.set(stepKey, {
          count: sample.count + 1,
          totalMs: sample.totalMs + elapsedMs
        });
      },
      recordFailure: (title, reason) => {
        entry.failureCount++;
        // 先に起きたものを残す。後から来た大量の失敗で最初の手がかりを押し流さない
        if (entry.failures.length < MAX_RECORDED_FAILURES) entry.failures.push({ title, reason });
      },
      countUp: (key, label) => {
        const existing = entry.counters.get(key);
        entry.counters.set(key, { key, label, count: (existing?.count ?? 0) + 1 });
      },
      recordRecent: (title, detail) => {
        entry.recent.unshift({ title, detail });
        if (entry.recent.length > MAX_RECORDED_RECENT) entry.recent.length = MAX_RECORDED_RECENT;
      },
      isCanceled: () => entry.canceled
    };
  }

  private settle(entry: TaskEntry, status: TaskStatus, summary: string): void {
    entry.status = status;
    entry.summary = summary;
    entry.detail = null;
    entry.finishedAt = new Date().toISOString();
  }
}

/** 外へ出す値は必ず複製する（受け取り側の書き換えが内部状態へ漏れない） */
function toSnapshot(entry: TaskEntry): TaskSnapshot {
  const steps = entry.steps.map((s) => ({ ...s }));
  return {
    id: entry.spec.id,
    label: entry.spec.label,
    status: entry.status,
    done: steps.reduce((sum, s) => sum + s.done, 0),
    total: steps.reduce((sum, s) => sum + s.total, 0),
    steps,
    detail: entry.detail,
    startedAt: entry.startedAt,
    finishedAt: entry.finishedAt,
    etaMs:
      entry.status === 'running' && entry.spec.costs !== undefined
        ? estimateRemainingMs(steps, entry.spec.costs, entry.samples)
        : null,
    failures: entry.failures.map((f) => ({ ...f })),
    failureCount: entry.failureCount,
    summary: entry.summary,
    counters: [...entry.counters.values()].map((c) => ({ ...c })),
    recent: entry.recent.map((r) => ({ ...r }))
  };
}

/** アプリ全体で 1 つ。テストは new して隔離する */
export const backgroundTasks = new BackgroundTaskRegistry();
