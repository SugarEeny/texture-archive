import type { PrismaClient } from '../prismaClient';
import type { AccessScope } from '../contentScope';
import { loadRelations } from './loadRelations';
import { resolveNextWork } from './resolveNextWork';
import type { ContentRelationsPayload } from './types';

const MAIN_SELECT = { id: true, seriesId: true, volNumber: true } as const;

/**
 * 作品詳細と書き込み API が返す relations + nextWork。
 * 関連付けは本体に付くので、バリアントの id は本体へ解決してから読む。
 */
export async function loadRelationsPayload(
  db: PrismaClient,
  contentId: number,
  scope: AccessScope,
  userId: string
): Promise<ContentRelationsPayload> {
  const content = await db.content.findUnique({
    where: { id: contentId },
    select: { ...MAIN_SELECT, parentContent: { select: MAIN_SELECT } }
  });
  if (!content) return { relations: [], nextWork: null };
  const main = content.parentContent ?? content;
  const relations = await loadRelations(db, main.id, scope, userId);
  return { relations, nextWork: await resolveNextWork(db, main, relations, scope, userId) };
}
