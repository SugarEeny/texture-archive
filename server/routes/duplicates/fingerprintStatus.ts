import { Router } from 'express';
import { asyncHandler } from '../../helpers/asyncHandler';
import {
  countByKind,
  loadBackfillCandidates,
  selectBackfillTargets
} from '../../helpers/duplicates/backfillTargets';
import { isFpcalcAvailable } from '../../helpers/fingerprint/fpcalcAvailability';
import type { PrismaClient } from '../../helpers/prismaClient';

/**
 * 指紋の計算状況。
 *
 * **指紋が無い作品は重複スキャンに一切出てこない。** 候補が 0 件なのが
 * 「重複が無いから」なのか「まだ計算していないから」なのかは、この件数を
 * 見ないと区別できない。だから重複整理の画面で最初に出す。
 */
export function createFingerprintStatusRouter(db: PrismaClient): Router {
  const router = Router();

  router.get(
    '/duplicates/fingerprint-status',
    asyncHandler(async (_req, res) => {
      // 互いに依存しないので並列に取る（fpcalc の初回判定は外部コマンドの起動を伴う）
      const [candidates, fpcalcAvailable] = await Promise.all([
        loadBackfillCandidates(db),
        isFpcalcAvailable()
      ]);
      const targets = selectBackfillTargets(candidates);
      res.json({
        pending: countByKind(targets),
        pendingTotal: targets.length,
        // 無い環境では音声の指紋だけ静かに無効になる。画面が理由を出せるように返す
        fpcalcAvailable
      });
    })
  );

  return router;
}
