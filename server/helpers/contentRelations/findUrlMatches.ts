import { domainToUnicode } from 'node:url';
import { Prisma, type PrismaClient } from '../prismaClient';
import { withMaturity, type AccessScope } from '../contentScope';
import { relationUrlKey } from './relationUrl';

const MATCH_LIMIT = 10;

export interface RelationUrlMatch {
  id: number;
  title: string;
  thumbnailUrl: string | null;
  contentTypeId: string;
  platformName: string | null;
}

/** 壊れた % 列は読み替えずにそのまま返す */
function decodePath(path: string): string {
  try {
    return decodeURI(path);
  } catch {
    return path;
  }
}

/**
 * DB を粗く絞るための「ホスト + パス」。保存されている url は trim しただけなので、
 * 鍵の形（punycode・% 符号化）と入力したままの形の両方で探す。
 */
function needlesOf(key: string): string[] {
  const hostAndPath = key.split('?')[0];
  const slash = hostAndPath.indexOf('/');
  const host = slash < 0 ? hostAndPath : hostAndPath.slice(0, slash);
  const path = slash < 0 ? '' : hostAndPath.slice(slash);
  const hosts = [host, domainToUnicode(host) || host];
  const paths = [path, decodePath(path)];
  return [...new Set(hosts.flatMap((h) => paths.map((p) => h + p)))];
}

/** url が同じページを指す作品の id（バリアントのまま） */
async function findMatchingIds(db: PrismaClient, url: string): Promise<number[]> {
  const key = relationUrlKey(url);
  if (!key) return [];
  // LIKE は % と _ がワイルドカードになり URL と相性が悪いので instr で部分一致を見る
  const conditions = needlesOf(key).map(
    (needle) => Prisma.sql`instr(lower(url), lower(${needle})) > 0`
  );
  const rows = await db.$queryRaw<{ id: number | bigint; url: string }[]>`
    SELECT id, url FROM contents
    WHERE deleted_at IS NULL AND (${Prisma.join(conditions, ' OR ')})`;
  return rows.filter((r) => relationUrlKey(r.url) === key).map((r) => Number(r.id));
}

/** 未所持として入力した URL を持つ登録済みの作品（本体で返す） */
export async function findUrlMatches(
  db: PrismaClient,
  url: string,
  scope: AccessScope
): Promise<RelationUrlMatch[]> {
  const ids = await findMatchingIds(db, url);
  if (ids.length === 0) return [];
  const hits = await db.content.findMany({
    where: withMaturity({ id: { in: ids } }, scope),
    select: { id: true, parentContentId: true }
  });
  if (hits.length === 0) return [];
  const rows = await db.content.findMany({
    where: withMaturity(
      { id: { in: hits.map((h) => h.parentContentId ?? h.id) }, deletedAt: null },
      scope
    ),
    orderBy: { id: 'asc' },
    take: MATCH_LIMIT,
    select: {
      id: true,
      title: true,
      thumbnailPath: true,
      contentTypeId: true,
      platform: { select: { name: true } }
    }
  });
  return rows.map((r) => ({
    id: r.id,
    title: r.title,
    thumbnailUrl: r.thumbnailPath ? `/api/media/${r.id}/thumbnail` : null,
    contentTypeId: r.contentTypeId,
    platformName: r.platform?.name ?? null
  }));
}
