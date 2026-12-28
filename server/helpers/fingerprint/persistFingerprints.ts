import type { FingerprintKind } from '../duplicates/blockIndex';
import { FINGERPRINT_VERSION } from '../duplicates/duplicateConstants';
import type { PrismaClient } from '../prismaClient';
import { fingerprintKindFor } from './fingerprintKind';
import { persistAudioFingerprints, type FpcalcRunner } from './persistAudioFingerprints';
import { persistImageFingerprints } from './persistImageFingerprints';
import { persistVideoFingerprints } from './persistVideoFingerprints';
import type { FrameExtractor } from './videoFingerprint';

/**
 * 作品 1 件の指紋を、種別に応じて計算して保存する。
 *
 * ここが finalize とバックフィルの共通の入口になる。
 */
export interface PersistFingerprintDeps {
  /** 動画のフレーム抽出。テストで実 ffmpeg を避けるために差し替える */
  extractFrame?: FrameExtractor;
  /** 音声の指紋計算。テストで実 fpcalc を避けるために差し替える */
  runFpcalc?: FpcalcRunner;
}

export async function persistFingerprints(
  db: PrismaClient,
  contentId: number,
  dataDir: string,
  deps: PersistFingerprintDeps = {}
): Promise<{ kind: FingerprintKind | 'none'; points: number }> {
  const content = await db.content.findUnique({
    where: { id: contentId },
    select: { contentTypeId: true }
  });
  if (content === null) return { kind: 'none', points: 0 };

  const kind = fingerprintKindFor(content.contentTypeId);
  if (kind === 'image') return persistImageFingerprints(db, contentId);
  if (kind === 'video') return persistVideoFingerprints(db, contentId, dataDir, deps.extractFrame);
  if (kind === 'audio') return persistAudioFingerprints(db, contentId, dataDir, deps.runFpcalc);

  // 指紋を取れない種別（ゲーム・小説・その他ファイル）。版だけ立てて
  // バックフィルが毎回この作品を掴まないようにする。種別を変えて取り直した場合に
  // 古い指紋が残らないよう、ここでも消しておく
  await db.$transaction(async (tx) => {
    await tx.contentFingerprint.deleteMany({ where: { contentId } });
    await tx.audioFingerprint.deleteMany({ where: { contentId } });
    await tx.content.update({
      where: { id: contentId },
      data: { fingerprintVersion: FINGERPRINT_VERSION, fingerprintedAt: new Date() }
    });
  });
  return { kind: 'none', points: 0 };
}
