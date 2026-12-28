import { FINGERPRINT_VERSION, IMAGE_REPRESENTATIVE_LIMIT } from '../duplicates/duplicateConstants';
import type { PrismaClient } from '../prismaClient';
import { selectImageRepresentatives } from './imageFingerprint';

/**
 * 画像系（漫画 / CG 集 / 画像 / PDF）の代表指紋を保存する。
 *
 * ここでは画像のデコードをしない。全ページの dHash は finalize が ImageMeta に
 * 入れているので、そこから代表点を選ぶだけで済む。だから既存作品への
 * バックフィルも DB 走査だけで終わる（動画・音声と違ってファイルを読まない）。
 */
export async function persistImageFingerprints(
  db: PrismaClient,
  contentId: number
): Promise<{ kind: 'image'; points: number }> {
  const metas = await db.imageMeta.findMany({
    where: { contentId },
    select: { fileIndex: true, entryIndex: true, pHash64: true }
  });
  const picked = selectImageRepresentatives(metas, IMAGE_REPRESENTATIVE_LIMIT);

  // 入れ替えと計算済みの記録は原子的に行う。途中で落ちて「指紋は消えたが
  // 版だけ新しい」状態になると、バックフィルがその作品を二度と拾わない
  await db.$transaction(async (tx) => {
    await tx.contentFingerprint.deleteMany({ where: { contentId, kind: 'image' } });
    if (picked.length > 0) {
      await tx.contentFingerprint.createMany({
        data: picked.map((m, ordinal) => ({
          contentId,
          kind: 'image',
          ordinal,
          hash: m.pHash64,
          fileIndex: m.fileIndex,
          entryIndex: m.entryIndex
        }))
      });
    }
    // 0 点でも版は立てる。「未計算」と「計算したが縮退のみで採れなかった」を
    // 区別しないと、バックフィルが同じ作品を掴み続ける
    await tx.content.update({
      where: { id: contentId },
      data: { fingerprintVersion: FINGERPRINT_VERSION, fingerprintedAt: new Date() }
    });
  });

  return { kind: 'image', points: picked.length };
}
