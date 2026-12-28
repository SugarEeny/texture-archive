import { readAppSettings } from '../../../helpers/appSettings';
import type { StepCode } from '../../../helpers/finalizeStream';
import { fingerprintKindFor } from '../../../helpers/fingerprint/fingerprintKind';
import { persistFingerprints } from '../../../helpers/fingerprint/persistFingerprints';
import { logger } from '../../../helpers/logger';
import type { PrismaClient } from '../../../helpers/prismaClient';

/**
 * finalize の最後に重複検出用の指紋を計算する。
 *
 * 設定で種別ごとに切れる。動画は 1 本あたり数秒かかる（16 フレームの抽出）ので、
 * 要らない人がオフにできる余地を残してある。画像は ImageMeta から代表点を
 * 選ぶだけなので実質ゼロコスト。
 *
 * **失敗しても finalize は成功させる。** 指紋はあくまで重複検出の材料で、
 * 作品の登録そのものとは独立している。取れなかったぶんは後から
 * `scripts/backfill-fingerprints.ts` で追いかけられる。
 *
 * バリアントの子は計算しない。重複スキャンの母集団が `parentContentId: null` に
 * 絞られており、子が候補に出ることはないため。
 */
export async function computeFingerprints(
  db: PrismaClient,
  dataDir: string,
  contentId: number,
  contentTypeId: string,
  writeProgress: (step: StepCode) => void
): Promise<void> {
  const kind = fingerprintKindFor(contentTypeId);
  if (kind === null) return;

  try {
    const settings = await readAppSettings(dataDir);
    if (!settings.duplicates.fingerprintOnUpload[kind]) return;

    writeProgress('fingerprinting');
    const result = await persistFingerprints(db, contentId, dataDir);
    logger.info('finalize', 'fingerprints computed', {
      contentId,
      kind: result.kind,
      points: result.points
    });
  } catch (err) {
    logger.warn('finalize', 'persistFingerprints failed', { contentId, err });
  }
}
