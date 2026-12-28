import path from 'path';
import { FINGERPRINT_VERSION, IMAGE_REPRESENTATIVE_LIMIT } from '../duplicates/duplicateConstants';
import type { PrismaClient } from '../prismaClient';
import { toAbsoluteContentPath } from '../storage/contentStorage';
import { extractVideoFingerprints, type FrameExtractor } from './videoFingerprint';

/**
 * 動画の代表指紋を保存する。
 *
 * 画像と違って実ファイルを読む必要があるため、既存作品へのバックフィルでは
 * ここが支配的なコストになる（実測 4.5 秒/本・2560×1440 の 19 秒動画で 16 点）。
 */
export async function persistVideoFingerprints(
  db: PrismaClient,
  contentId: number,
  dataDir: string,
  extract?: FrameExtractor
): Promise<{ kind: 'video'; points: number }> {
  const content = await db.content.findUnique({
    where: { id: contentId },
    select: { path: true }
  });
  // finalize 前はファイルがまだ置かれていないだけなので、計算済みにはしない。
  // 版を立ててしまうとバックフィルが二度と拾わなくなる
  if (content?.path == null) return { kind: 'video', points: 0 };

  const files = await db.contentFile.findMany({
    where: { contentId },
    select: { fileIndex: true, fileName: true, length: true },
    orderBy: { fileIndex: 'asc' }
  });
  // 尺が分からないファイルからは位置を決められない
  const usable = files.filter(
    (f): f is { fileIndex: number; fileName: string; length: number } =>
      f.fileName !== null && f.length !== null && f.length > 0
  );

  const rows: { ordinal: number; hash: string; posMs: number; fileIndex: number }[] = [];
  if (usable.length > 0) {
    // 分割された動画も 1 作品なので、全ファイルから按分して取る
    const perFile = Math.ceil(IMAGE_REPRESENTATIVE_LIMIT / usable.length);
    const base = toAbsoluteContentPath(dataDir, content.path);

    for (const f of usable) {
      if (rows.length >= IMAGE_REPRESENTATIVE_LIMIT) break;
      const points = await extractVideoFingerprints(
        path.join(base, f.fileName),
        f.length,
        perFile,
        extract
      );
      for (const p of points) {
        if (rows.length >= IMAGE_REPRESENTATIVE_LIMIT) break;
        rows.push({ ordinal: rows.length, hash: p.hash, posMs: p.posMs, fileIndex: f.fileIndex });
      }
    }
  }

  await db.$transaction(async (tx) => {
    await tx.contentFingerprint.deleteMany({ where: { contentId, kind: 'video' } });
    if (rows.length > 0) {
      await tx.contentFingerprint.createMany({
        data: rows.map((r) => ({ contentId, kind: 'video', ...r }))
      });
    }
    // ファイルはあるのに 1 点も取れなかった場合も計算済みにする。壊れたファイルを
    // 何度も読み直しても無駄なため。再計算したいときは版を上げるか --force を使う
    await tx.content.update({
      where: { id: contentId },
      data: { fingerprintVersion: FINGERPRINT_VERSION, fingerprintedAt: new Date() }
    });
  });

  return { kind: 'video', points: rows.length };
}
