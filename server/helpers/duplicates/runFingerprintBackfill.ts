import type { FingerprintKind } from './blockIndex';
import { BACKFILL_KIND_ORDER, type BackfillTarget } from './backfillTargets';
import type { StepCost } from '../backgroundTasks/etaEstimate';
import type { TaskContext, TaskStep } from '../backgroundTasks/taskTypes';

/**
 * 指紋の追いかけ計算の本体。
 *
 * **DB もファイルも知らない。** 対象の一覧と「1 件を処理する関数」を受け取るだけなので、
 * 順序・並列度・中断・失敗の扱いをテストで固められる。DB の読み書きは呼び出し側
 * （`routes/duplicates/backfill.ts`）が束ねる。
 *
 * 種別をまたいで混ぜず、**安い種別から順に片付ける**。動画と画像を混ぜると
 * 1 件あたりのコストが 150 倍違うため進捗の進み方が途中で激変し、
 * 残り時間も当たらない。安いものが先に終われば早い段階で候補が出始める。
 */

export const FINGERPRINT_BACKFILL_TASK_ID = 'fingerprint-backfill';
export const FINGERPRINT_BACKFILL_LABEL = 'ハッシュ計算';

/**
 * 種別ごとの並列度。**控えめに固定する**（視聴しながらでも実用に耐える重さ）。
 * DB は better-sqlite3 が同期なのでどのみち直列。効くのは sharp のデコード
 * （libuv スレッドプール）と ffmpeg の子プロセス。
 */
export const BACKFILL_CONCURRENCY: Record<FingerprintKind, number> = {
  image: 4,
  audio: 2,
  video: 2
};

/**
 * 実測が溜まるまでの 1 件あたり想定ミリ秒。
 * 画像が桁違いに安いのは ImageMeta から代表点を選ぶだけでファイルを読まないため。
 */
export const BACKFILL_PRIOR_MS: Record<FingerprintKind, number> = {
  image: 30,
  audio: 500,
  video: 4500
};

/** 画面に出す種別の名前。設定画面の指紋トグルと同じ言い回しに揃える */
export const BACKFILL_KIND_LABEL: Record<FingerprintKind, string> = {
  image: '画像・漫画・CG集・PDF',
  video: '動画',
  audio: '音声'
};

/** 残り時間の推定に渡すコスト表 */
export const BACKFILL_STEP_COSTS: ReadonlyMap<string, StepCost> = new Map(
  BACKFILL_KIND_ORDER.map((kind) => [
    kind,
    { priorMs: BACKFILL_PRIOR_MS[kind], concurrency: BACKFILL_CONCURRENCY[kind] }
  ])
);

/** 1 件を処理する。投げたら失敗として記録され、走査は続く */
export type PersistOne = (target: BackfillTarget) => Promise<void>;

export async function runFingerprintBackfill(
  ctx: TaskContext,
  targets: readonly BackfillTarget[],
  persist: PersistOne
): Promise<string> {
  const byKind = groupByKind(targets);
  const steps: TaskStep[] = [...byKind].map(([kind, list]) => ({
    key: kind,
    label: BACKFILL_KIND_LABEL[kind],
    done: 0,
    total: list.length
  }));
  ctx.setSteps(steps);
  if (targets.length === 0) return '計算する作品がありませんでした';

  let succeeded = 0;
  let failed = 0;

  for (const [kind, list] of byKind) {
    if (ctx.isCanceled()) break;
    await runKind(ctx, kind, list, persist, {
      onSuccess: () => succeeded++,
      onFailure: () => failed++
    });
  }
  ctx.setDetail(null);

  const processed = succeeded + failed;
  const failedPart = failed > 0 ? ` / ${failed} 件失敗` : '';
  if (ctx.isCanceled()) {
    const remaining = targets.length - processed;
    return `中断しました（${succeeded} 件計算 / 未処理 ${remaining} 件${failedPart}）`;
  }
  return `${succeeded} 件のハッシュを計算しました${failedPart}`;
}

/** 対象を種別でまとめ、安い順に並べる。対象の無い種別は出さない */
function groupByKind(targets: readonly BackfillTarget[]): Map<FingerprintKind, BackfillTarget[]> {
  const out = new Map<FingerprintKind, BackfillTarget[]>();
  for (const kind of BACKFILL_KIND_ORDER) {
    const list = targets.filter((t) => t.kind === kind);
    if (list.length > 0) out.set(kind, list);
  }
  return out;
}

/**
 * 1 種別ぶんをワーカープールで回す。
 *
 * chunk して Promise.all だと、遅い 1 本が同じ塊の速いものを待たせる。
 * 1 件終わったら次を取る形にする。
 */
async function runKind(
  ctx: TaskContext,
  kind: FingerprintKind,
  list: readonly BackfillTarget[],
  persist: PersistOne,
  hooks: { onSuccess: () => void; onFailure: () => void }
): Promise<void> {
  let cursor = 0;

  const worker = async (): Promise<void> => {
    for (;;) {
      // 進行中の 1 件は最後までやる。次を取る前に降りる
      if (ctx.isCanceled()) return;
      const target = list[cursor++];
      if (target === undefined) return;

      ctx.setDetail(target.title);
      const startedAt = Date.now();
      try {
        await persist(target);
        hooks.onSuccess();
      } catch (err) {
        // 壊れたファイル 1 本で数千件を止めない
        hooks.onFailure();
        ctx.recordFailure(target.title, err instanceof Error ? err.message : String(err));
      }
      // 失敗も「処理を終えた」に数える。数えないとバーが最後まで届かず、
      // 終わっているのに止まっているように見える
      ctx.advance(kind, Date.now() - startedAt);
    }
  };

  const workers = Math.min(BACKFILL_CONCURRENCY[kind], list.length);
  await Promise.all(Array.from({ length: workers }, () => worker()));
}
