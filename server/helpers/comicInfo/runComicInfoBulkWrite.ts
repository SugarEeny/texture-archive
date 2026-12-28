import {
  BULK_WRITE_STEP_ORDER,
  type BulkWriteStep,
  type BulkWriteTarget
} from './bulkWriteTargets';
import {
  BULK_OUTCOME_LABEL,
  classifyBulkOutcome,
  type BulkOutcome,
  type BulkOutcomeKey
} from './comicInfoBulkOutcome';
import type { ApplyComicInfoWriteResult } from './applyComicInfoWrite';
import type { StepCost } from '../backgroundTasks/etaEstimate';
import type { TaskContext, TaskStep } from '../backgroundTasks/taskTypes';

/**
 * ComicInfo.xml の一括書き込みの本体。
 *
 * **DB もファイルも知らない。** 対象の一覧（`selectBulkWriteTargets` で並べ済み）と
 * 「1 件を書き込む関数」を受け取るだけ（`runFingerprintBackfill` と同じ設計）。
 * 並列度は 1（cbz の rename を伴う重い I/O を並べても得しない上、
 * `applyComicInfoWrite` のプロセス内ロックで直列化されるだけ）。
 *
 * ディスク満杯・権限落ちなどは 1 件ずつ失敗しても気付きにくいため、
 * `write-failed` が連続したら走査を諦めて中止する（`CONSECUTIVE_WRITE_FAILURE_LIMIT`）。
 */

export const COMIC_INFO_BULK_WRITE_TASK_ID = 'comic-info-bulk-write';
export const COMIC_INFO_BULK_WRITE_LABEL = 'ComicInfo の一括書き込み';

export const BULK_WRITE_STEP_LABEL: Record<BulkWriteStep, string> = {
  new: '未書き込みの cbz',
  recheck: '書き込み済みの見直し'
};

/** 実測が溜まるまでの 1 件あたり想定ミリ秒。new は cbz を作り直す分だけ recheck より重い */
export const BULK_WRITE_PRIOR_MS: Record<BulkWriteStep, number> = {
  new: 600,
  recheck: 80
};

/** 残り時間の推定に渡すコスト表（並列度は 1 固定） */
export const BULK_WRITE_STEP_COSTS: ReadonlyMap<string, StepCost> = new Map(
  BULK_WRITE_STEP_ORDER.map((step) => [
    step,
    { priorMs: BULK_WRITE_PRIOR_MS[step], concurrency: 1 }
  ])
);

/** これだけ連続で write-failed が続いたら、ディスク等の環境要因を疑って走査を諦める */
export const CONSECUTIVE_WRITE_FAILURE_LIMIT = 5;

export type WriteOne = (target: BulkWriteTarget) => Promise<ApplyComicInfoWriteResult>;

/** counters（Map）から要約に出す順。0 件の項目は呼び出し側で省く */
const SUMMARY_ORDER: readonly BulkOutcomeKey[] = [
  'written',
  'skip:up-to-date',
  'skip:foreign',
  'skip:processing',
  'skip:gone',
  'failed'
];

/** 対象を step でまとめ、宣言順に並べる。対象の無い step は出さない */
function groupByStep(targets: readonly BulkWriteTarget[]): Map<BulkWriteStep, BulkWriteTarget[]> {
  const out = new Map<BulkWriteStep, BulkWriteTarget[]>();
  for (const step of BULK_WRITE_STEP_ORDER) {
    const list = targets.filter((t) => t.step === step);
    if (list.length > 0) out.set(step, list);
  }
  return out;
}

/** writeOne の結果を分類する。throw は「書き込み失敗」に丸めて続行させる */
async function classifyOne(target: BulkWriteTarget, writeOne: WriteOne): Promise<BulkOutcome> {
  try {
    return classifyBulkOutcome(await writeOne(target));
  } catch (err) {
    return {
      key: 'failed',
      label: BULK_OUTCOME_LABEL.failed,
      reason: err instanceof Error ? err.message : String(err),
      isWriteFailure: true
    };
  }
}

function summaryParts(counters: ReadonlyMap<BulkOutcomeKey, number>): string[] {
  return SUMMARY_ORDER.flatMap((key) => {
    const count = counters.get(key) ?? 0;
    return count === 0 ? [] : [`${count} 件${BULK_OUTCOME_LABEL[key]}`];
  });
}

export async function runComicInfoBulkWrite(
  ctx: TaskContext,
  targets: readonly BulkWriteTarget[],
  writeOne: WriteOne
): Promise<string> {
  const byStep = groupByStep(targets);
  const steps: TaskStep[] = [...byStep].map(([step, list]) => ({
    key: step,
    label: BULK_WRITE_STEP_LABEL[step],
    done: 0,
    total: list.length
  }));
  ctx.setSteps(steps);
  if (targets.length === 0) return '対象の cbz はありません';

  const counters = new Map<BulkOutcomeKey, number>();
  let consecutiveWriteFailures = 0;
  let processed = 0;

  loop: for (const [step, list] of byStep) {
    for (const target of list) {
      // 進行中の 1 件は最後までやる。次を取る前に降りる
      if (ctx.isCanceled()) break loop;

      ctx.setDetail(target.title);
      const startedAt = Date.now();
      const outcome = await classifyOne(target, writeOne);
      processed++;

      counters.set(outcome.key, (counters.get(outcome.key) ?? 0) + 1);
      ctx.countUp(outcome.key, outcome.label);
      ctx.recordRecent(target.title, outcome.label);
      if (outcome.key === 'failed')
        ctx.recordFailure(target.title, outcome.reason ?? outcome.label);
      ctx.advance(step, Date.now() - startedAt);

      consecutiveWriteFailures = outcome.isWriteFailure ? consecutiveWriteFailures + 1 : 0;
      if (consecutiveWriteFailures >= CONSECUTIVE_WRITE_FAILURE_LIMIT) {
        throw new Error(
          `書き込みに${CONSECUTIVE_WRITE_FAILURE_LIMIT}件連続で失敗したため中止しました（ディスクの空き容量や権限を確認してください）`
        );
      }
    }
  }
  ctx.setDetail(null);

  if (ctx.isCanceled()) {
    const remaining = targets.length - processed;
    const parts = summaryParts(counters);
    const head = parts.length > 0 ? `${parts.join(' / ')} / ` : '';
    return `中断しました（${head}未処理 ${remaining} 件）`;
  }

  const parts = summaryParts(counters);
  return parts.length === 0 ? '対象の cbz はありません' : parts.join(' / ');
}
