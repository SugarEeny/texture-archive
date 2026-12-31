import type { PrismaClient } from '../prismaClient';
import type { FolderImportWaitingHint } from './importDtoTypes';

interface HintRow {
  id: number;
  scanId: number;
  externalId: string | null;
  matchKind: string;
  decision: string;
}

const CHOOSE_PLATFORM = 'スキャンの設定でプラットフォームを選び、スキャンし直してください';

/**
 * 採録待ちの件が、採録を集める**以外の方法**で直せるなら、その理由と次にすることを返す。
 * 本当に採録が無いだけなら入れない。
 *
 * 1 ページぶんの件だけを引くので、変数の上限には当たらない。
 */
export async function loadWaitingHints(
  db: PrismaClient,
  rows: readonly HintRow[]
): Promise<Map<number, FolderImportWaitingHint>> {
  const waiting = rows.filter((row) => row.matchKind === 'waiting' && row.decision === 'none');
  const externalIds = [
    ...new Set(waiting.map((row) => row.externalId).filter((id) => id !== null))
  ];
  if (externalIds.length === 0) return new Map();
  const [scans, platforms] = await Promise.all([
    db.folderImportScan.findMany({
      where: { id: { in: [...new Set(waiting.map((row) => row.scanId))] } },
      select: { id: true, platformId: true }
    }),
    db.platform.findMany({ select: { id: true, name: true } })
  ]);
  // 索引は (platformId, externalId) の順。ID だけで絞ると、採録の全件をたどってしまう
  const collected = await db.collectedMetadata.findMany({
    where: {
      platformId: { in: platforms.map((platform) => platform.id) },
      externalId: { in: externalIds }
    },
    select: { externalId: true, platformId: true }
  });
  const nameOf = new Map(platforms.map((platform) => [platform.id, platform.name]));
  const platformIdOf = new Map(scans.map((scan) => [scan.id, scan.platformId]));

  const hintOf = ({ scanId, externalId }: HintRow): FolderImportWaitingHint | null => {
    const platformId = platformIdOf.get(scanId) ?? null;
    const found = collected.filter((row) => row.externalId === externalId);
    if (platformId !== null && found.some((row) => row.platformId === platformId)) {
      return {
        message: '照合の後に採録が届いています',
        action: '「照合だけやり直す」を押してください'
      };
    }
    if (found.length > 0) {
      return {
        message: `「${nameOf.get(found[0].platformId)}」に同じ ID の採録があります`,
        action: CHOOSE_PLATFORM
      };
    }
    return platformId === null
      ? {
          message: 'プラットフォームが未選択のため、ID では照合していません',
          action: CHOOSE_PLATFORM
        }
      : null;
  };

  const hints = new Map<number, FolderImportWaitingHint>();
  for (const row of waiting) {
    const hint = hintOf(row);
    if (hint !== null) hints.set(row.id, hint);
  }
  return hints;
}
