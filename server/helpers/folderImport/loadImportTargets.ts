import type { PrismaClient } from '../prismaClient';
import type { ImportTarget } from './matchImportUnits';

/** 値へ絶対に現れない NUL 区切り（`linkedContents.ts` の contentKey と同じ流儀） */
function externalKey(platformId: number | null, externalId: string | null): string | null {
  return platformId === null || externalId === null ? null : `${platformId}\0${externalId}`;
}

/**
 * 照合の相手（採録と作品）を読む。同じ外部 ID の採録と作品は、作品を主にして 1 つにまとめる。
 *
 * 採録と作品の間にはリレーションが無いので、鍵の値をメモリで突き合わせる（`applyPlan.ts` と同じ）。
 * 読むのは数列だけなので、数万件でも軽い。
 *
 * @param platformId 走査の設定のプラットフォーム。null なら全プラットフォームが相手になるが、
 *   同じ番号が別のサイトの別の作品を指しうるので、外部 ID では照合させない
 */
export async function loadImportTargets(
  db: PrismaClient,
  platformId: number | null
): Promise<ImportTarget[]> {
  const [collectedRows, contentRows] = await Promise.all([
    db.collectedMetadata.findMany({
      where: platformId === null ? {} : { platformId },
      select: { id: true, platformId: true, externalId: true, title: true },
      orderBy: { id: 'asc' }
    }),
    db.content.findMany({
      where: {
        parentContentId: null,
        // プラットフォーム未設定の作品は、後から埋める前提で相手に残す
        ...(platformId === null ? {} : { OR: [{ platformId }, { platformId: null }] })
      },
      select: {
        id: true,
        title: true,
        platformId: true,
        externalId: true,
        contentTypeId: true,
        path: true,
        fileSourceContentId: true,
        deletedAt: true
      },
      orderBy: { id: 'asc' }
    })
  ]);

  const usableId = (externalId: string | null) => (platformId === null ? null : externalId);
  const byKey = new Map<string, ImportTarget>();
  const targets = contentRows.map((row): ImportTarget => {
    // 記事はファイルを持たない作品形式なので、付けられる側には入れない
    const hasFiles =
      row.path !== null || row.fileSourceContentId !== null || row.contentTypeId === 'article';
    const target: ImportTarget = {
      contentId: row.id,
      collectedId: null,
      externalId: row.platformId === null ? null : usableId(row.externalId),
      title: row.title,
      state: row.deletedAt !== null ? 'trashed' : hasFiles ? 'hasFiles' : 'open'
    };
    const key = externalKey(row.platformId, row.externalId);
    if (key !== null) byKey.set(key, target);
    return target;
  });

  for (const row of collectedRows) {
    const linked = byKey.get(`${row.platformId}\0${row.externalId}`);
    if (linked) {
      linked.collectedId = row.id;
      continue;
    }
    targets.push({
      contentId: null,
      collectedId: row.id,
      externalId: usableId(row.externalId),
      title: row.title ?? '',
      state: 'open'
    });
  }
  return targets;
}
