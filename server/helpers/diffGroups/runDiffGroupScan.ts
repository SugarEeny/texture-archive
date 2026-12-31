import type { DiffGroupScanCandidate } from './diffGroupTargets';
import type { StepCost } from '../backgroundTasks/etaEstimate';
import type { TaskContext } from '../backgroundTasks/taskTypes';

/**
 * 差分グループの一括走査の本体。
 *
 * **DB もファイルも知らない。** 対象の一覧と「1 家族を処理する関数」を受け取るだけ。
 * 1 家族を処理する関数は呼び出し側が注入する（`computeAndPersistDiffGroups` を想定）。
 * 同じディレクトリの `loadPageBuffers.ts` / `computeDiffGroups.ts` には触れない。
 *
 * 並列 2 の根拠: 1 家族の中でデコードが `DIFF_DECODE_CONCURRENCY`（4）並列走るので
 * sharp の同時実行は最大 8。サーバは `UV_THREADPOOL_SIZE=10` で起動している。
 */

export const DIFF_GROUP_SCAN_TASK_ID = 'diff-group-scan';
export const DIFF_GROUP_SCAN_LABEL = '差分グループのスキャン';

/** 家族単位の並列度。控えめに固定する */
export const DIFF_GROUP_SCAN_CONCURRENCY = 2;

/** 残り時間の推定に渡すコスト表。実測が 3 件たまるまでこれを使う */
export const DIFF_GROUP_SCAN_STEP_COSTS: ReadonlyMap<string, StepCost> = new Map([
  ['family', { priorMs: 2000, concurrency: DIFF_GROUP_SCAN_CONCURRENCY }]
]);

export interface DiffGroupScanOutcome {
  groups: number;
  /** 候補ペア・ページ数の上限で打ち切ったか（一部だけ調べた） */
  truncated: boolean;
}

/** 1 家族を処理する。投げたら失敗として記録され、走査は続く */
export type DiffGroupScanOne = (target: DiffGroupScanCandidate) => Promise<DiffGroupScanOutcome>;

export async function runDiffGroupScan(
  ctx: TaskContext,
  targets: readonly DiffGroupScanCandidate[],
  doOne: DiffGroupScanOne
): Promise<string> {
  ctx.setSteps([{ key: 'family', label: '家族', done: 0, total: targets.length }]);
  if (targets.length === 0) return 'スキャンする家族はありません';

  let cursor = 0;
  let done = 0;
  let failed = 0;
  let groupsTotal = 0;

  const worker = async (): Promise<void> => {
    for (;;) {
      // 進行中の 1 件は最後までやる。次を取る前に降りる
      if (ctx.isCanceled()) return;
      const target = targets[cursor++];
      if (target === undefined) return;

      ctx.setDetail(target.title);
      const startedAt = Date.now();
      try {
        const outcome = await doOne(target);
        groupsTotal += outcome.groups;
        ctx.recordRecent(target.title, `${outcome.groups} 組`);
        if (outcome.truncated) ctx.countUp('truncated', '一部だけ調べた');
      } catch (err) {
        // 壊れた 1 家族で残りを止めない
        failed++;
        ctx.recordFailure(target.title, err instanceof Error ? err.message : String(err));
      }
      // 失敗も「処理を終えた」に数える。数えないとバーが最後まで届かない
      done++;
      ctx.advance('family', Date.now() - startedAt);
    }
  };

  const workers = Math.min(DIFF_GROUP_SCAN_CONCURRENCY, targets.length);
  await Promise.all(Array.from({ length: workers }, () => worker()));
  ctx.setDetail(null);

  const failedPart = failed > 0 ? `、失敗 ${failed}` : '';
  const canceledPart = ctx.isCanceled() ? '、中断' : '';
  return `${done} 家族をスキャン（${groupsTotal} 組）${failedPart}${canceledPart}`;
}
