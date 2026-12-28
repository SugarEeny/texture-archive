import type { PrismaClient } from '../prismaClient';
import type { StepCost } from '../backgroundTasks/etaEstimate';
import type { TaskContext } from '../backgroundTasks/taskTypes';
import { createImportBackup, pruneBackupDir } from '../backup/importBackup';
import { buildApplyPlan } from './applyPlan';
import { applyRow } from './applyRow';
import type { ApplyOptions } from './applyPlanTypes';
import { PLAN_CHANGE_LABELS, type PlanChange } from './applyDtoTypes';

export const APPLY_TASK_ID = 'inbox-apply';
export const APPLY_TASK_LABEL = '採録の一括反映';

/**
 * 残り時間の推定に使う想定コスト。**暫定値** —— 1 行の重さは書く項目数で振れるので、
 * 実測が `MIN_SAMPLES_FOR_MEASURED` 件（`etaEstimate.ts`）溜まればそちらに置き換わる。
 * `registry.start` の呼び出し側（`routes/inbox/apply.ts`）へ `costs` として渡す。
 */
export const APPLY_STEP_COSTS: ReadonlyMap<string, StepCost> = new Map([
  ['apply', { priorMs: 60, concurrency: 1 }]
]);

/** 変更点を「リリース日 2020-01-27 / タグ +3」のように 1 行へ要約する。画面の内訳と同じラベル表を使う */
function summarizeChanges(changes: readonly PlanChange[]): string {
  return changes.map((c) => `${PLAN_CHANGE_LABELS[c.key]} ${c.value}`).join(' / ');
}

/**
 * 一度に計画を組み立てる件数。数千件ぶんの採録・作品をまとめて `buildApplyPlan` へ渡すと
 * メモリに載り切らないため、`routes/inbox/apply.ts` の計画プレビューと同じ考え方で刻む。
 */
const CHUNK_SIZE = 100;

function chunk<T>(items: readonly T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

/**
 * 採録の一括反映の本体。`runFingerprintBackfill.ts` と違って DB とファイルを直接触る
 * —— 1 件ごとの計画自体が DB 依存（マスタ解決・現在値との突き合わせ）のため、
 * 「対象一覧 + 1 件処理する関数」という純粋な形には切り出せない。
 *
 * - `skipped` は止めずに次へ進む。例外は `recordFailure` に採録 id を残してから
 *   **そのまま投げて停止する**（`BackgroundTaskRegistry.start` が catch して status を
 *   'failed' にする。1 行のバグで残り全部を無言で失敗させたくないので、失敗はここで
 *   握りつぶさず、人が気付いて止められる形にする）
 * - 対象を選んでから条件を外れた行（鍵不一致・ゴミ箱行き）は `buildApplyPlan` が
 *   黙って落とす。進捗はチャンク内で id を突き合わせて埋め、バーが最後まで届くようにする
 */
export async function runApplyTask(
  ctx: TaskContext,
  db: PrismaClient,
  dataDir: string,
  ids: readonly number[],
  options: ApplyOptions,
  backup: boolean
): Promise<string> {
  ctx.setSteps([{ key: 'apply', label: '反映', done: 0, total: ids.length }]);

  if (backup) {
    ctx.setDetail('バックアップを作成しています');
    await createImportBackup(db, dataDir);
    ctx.setDetail(null);
  }

  let applied = 0;
  let skipped = 0;

  for (const idsChunk of chunk(ids, CHUNK_SIZE)) {
    if (ctx.isCanceled()) break;
    const planned = await buildApplyPlan(db, { ids: idsChunk, options });
    const byCollectedId = new Map(planned.map((p) => [p.plan.collectedId, p]));

    for (const id of idsChunk) {
      if (ctx.isCanceled()) break;
      const entry = byCollectedId.get(id);
      const startedAt = Date.now();
      if (entry === undefined) {
        // 対象を選んでから鍵不一致・ゴミ箱行きになった行。何も書かず進める
        skipped++;
        ctx.advance('apply', Date.now() - startedAt);
        continue;
      }
      try {
        const result = await applyRow(db, dataDir, entry.write);
        if (result === 'applied') {
          applied++;
          ctx.countUp('applied', '適用');
          ctx.recordRecent(entry.plan.contentTitle, summarizeChanges(entry.plan.changes));
        } else {
          skipped++;
          // 型上は string | null だが、'skipped' が返るのは changes が空のときで
          // planRow.ts が必ず理由を立てている。念のためのフォールバックのみ
          const reason = entry.plan.skipped ?? '入れるものがありません';
          ctx.countUp('skipped', 'スキップ');
          ctx.countUp(`skip:${reason}`, reason);
          ctx.recordRecent(entry.plan.contentTitle, `スキップ · ${reason}`);
        }
      } catch (err) {
        ctx.countUp('failed', '失敗');
        ctx.recordFailure(
          `#${entry.plan.collectedId} ${entry.plan.collectedTitle}`,
          err instanceof Error ? err.message : String(err)
        );
        throw err;
      }
      ctx.advance('apply', Date.now() - startedAt);
    }
  }

  if (backup) await pruneBackupDir(dataDir);

  const summary = `適用 ${applied} 件 / スキップ ${skipped} 件`;
  return ctx.isCanceled() ? `中断しました（${summary}）` : summary;
}
