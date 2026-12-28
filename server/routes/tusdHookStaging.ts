import * as fs from 'fs';
import { ensureDir } from '../helpers/storage';
import { logger } from '../helpers/logger';
import type { StagingMovePlan } from './tusdHookTarget';

/**
 * 作品の staging への移動の処理。`resolveTusdStagingMove`（`tusdHookTarget.ts`）が作った
 * 計画どおりにファイルを動かすだけ。呼び出し側（`createTusdHookRouter`）が失敗を握りつぶし
 * 200 を返す（tusd のフック再送ループを避けるため）ので、ここでは投げっぱなしでよい。
 *
 * 移すのは pre-finish（完了の応答の前）。続いて届く post-finish では本体がもう無いので何もしない。
 * post-finish だけを有効にした古い起動設定の tusd でも動くよう、本体が残っていれば移す。
 */
export async function handleStagingTarget(plan: StagingMovePlan): Promise<void> {
  if (!fs.existsSync(plan.srcPath)) return;
  ensureDir(plan.stagingDir);
  await fs.promises.rename(plan.srcPath, plan.destPath);
  if (fs.existsSync(plan.infoPath)) await fs.promises.unlink(plan.infoPath);
  logger.info('upload', `Staged (tusd): ${plan.filename} → ${plan.stagingDir}`);
}
