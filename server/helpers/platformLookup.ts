import type { PrismaClient } from './prismaClient';

export interface FoundPlatform {
  id: number;
  provisional: boolean;
}

const SELECT = { id: true, provisional: true } as const;

/**
 * 名前から Platform を引く（作らない）。入力は trim + NFC にそろえる。
 * 優先順は name → sourceName → 別名（PlatformAlias）。3 本を並列に引き、優先順で 1 件返す。
 * 無ければ null。呼び出し側（投函の ensureInboxPlatform / 人の操作の resolvePlatformId）が
 * 未登録をどう扱うか（仮作成 / 400）を決める。
 */
export async function findPlatformByName(
  db: PrismaClient,
  rawName: string
): Promise<FoundPlatform | null> {
  const name = rawName.trim().normalize('NFC');
  const [byName, bySource, byAlias] = await Promise.all([
    db.platform.findUnique({ where: { name }, select: SELECT }),
    db.platform.findUnique({ where: { sourceName: name }, select: SELECT }),
    db.platformAlias.findUnique({ where: { name }, select: { platform: { select: SELECT } } })
  ]);
  return byName ?? bySource ?? byAlias?.platform ?? null;
}
