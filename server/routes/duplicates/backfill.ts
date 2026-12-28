import { Router } from 'express';
import { z } from 'zod';
import { asyncHandler } from '../../helpers/asyncHandler';
import type { BackgroundTaskRegistry } from '../../helpers/backgroundTasks/taskRegistry';
import {
  loadBackfillCandidates,
  selectBackfillTargets
} from '../../helpers/duplicates/backfillTargets';
import {
  BACKFILL_STEP_COSTS,
  FINGERPRINT_BACKFILL_LABEL,
  FINGERPRINT_BACKFILL_TASK_ID,
  runFingerprintBackfill
} from '../../helpers/duplicates/runFingerprintBackfill';
import { isFpcalcAvailable } from '../../helpers/fingerprint/fpcalcAvailability';
import { persistFingerprints } from '../../helpers/fingerprint/persistFingerprints';
import { HttpError } from '../../helpers/HttpError';
import type { PrismaClient } from '../../helpers/prismaClient';

/**
 * 指紋の追いかけ計算。
 *
 * 指紋が無い作品は重複スキャンに**一切**出てこないので、既存作品にとっては
 * ここが実質の入口になる。`scripts/backfill-fingerprints.ts` と同じ母集団・
 * 同じ処理を、画面から押せるようにしたもの。
 *
 * 開始だけをここに置く（未計算件数は `fingerprintStatus.ts`、進捗の取得・中断・破棄は
 * `/background-tasks` 側）。
 * 開始の引数は種別の選択というタスク固有のものなので、共通化しない。
 */

const backfillBodySchema = z
  .object({
    /** 明示させる。既定で全部にすると「動画は後回し」が事故で潰れる */
    kinds: z.array(z.enum(['image', 'video', 'audio'])).min(1)
  })
  .strict();

export function createDuplicateBackfillRouter(
  db: PrismaClient,
  dataDir: string,
  registry: BackgroundTaskRegistry
): Router {
  const router = Router();

  router.post(
    '/duplicates/backfill',
    asyncHandler(async (req, res) => {
      const parsed = backfillBodySchema.safeParse(req.body);
      if (!parsed.success) {
        throw new HttpError(400, '入力が不正です', { issues: parsed.error.issues });
      }
      const { kinds } = parsed.data;

      // 黙って進めると「12 件計算しました」と出るのに 1 件も保存されない
      // （fpcalc が動かないと persistAudioFingerprints は版を立てずに戻る）
      if (kinds.includes('audio') && !(await isFpcalcAvailable())) {
        throw new HttpError(400, 'fpcalc が見つからないため音声のハッシュは計算できません');
      }

      const targets = selectBackfillTargets(await loadBackfillCandidates(db), { kinds });

      // 同じ種類が走っていれば registry が 409 を投げる
      const task = registry.start(
        {
          id: FINGERPRINT_BACKFILL_TASK_ID,
          label: FINGERPRINT_BACKFILL_LABEL,
          costs: BACKFILL_STEP_COSTS
        },
        (ctx) =>
          runFingerprintBackfill(ctx, targets, async (target) => {
            await persistFingerprints(db, target.id, dataDir);
          })
      );

      // 待たせない。進捗は /background-tasks で取る
      res.status(202).json({ task });
    })
  );

  return router;
}
