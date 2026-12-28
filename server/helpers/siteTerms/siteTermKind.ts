import type { PrismaClient, Prisma } from '../prismaClient';

/** $transaction の中からも呼べるようにトランザクションクライアントも受ける（tagResolver.ts と同じ） */
type Db = PrismaClient | Prisma.TransactionClient;

/**
 * 採録の用語対応表 `SiteTermAlias` が扱う種目。増やすときはここに足し、
 * 下の `TARGET_MASTER` にも対応するエントリを足す（`Record<SiteTermKind, ...>` なので、
 * エントリを足し忘れると型エラーになる）。
 */
export const SITE_TERM_KINDS = ['workFormat', 'ageRating'] as const;
export type SiteTermKind = (typeof SITE_TERM_KINDS)[number];

export function isSiteTermKind(v: string): v is SiteTermKind {
  return (SITE_TERM_KINDS as readonly string[]).includes(v);
}

/**
 * kind ごとの寄せ先マスタとの対応。**kind を足す時に触る唯一の場所**にする。
 *
 * `SiteTermAlias.targetId` は kind によって寄せ先マスタ（ContentType / MaturityRating）が
 * 変わるため FK を張っていない（`schema.prisma` の JSDoc 参照）。存在確認はここに集約し、
 * 対応表の CRUD ルート・`rememberSiteTerms` の双方がこの表を通して検証する。
 *
 * - `exists`: 1 件だけの登録・更新（`POST /term-aliases` 等）で使う単発の存在確認
 * - `findExistingIds`: 件数分をまとめて検証する場所（`rememberSiteTerms`）で使う。
 *   item ごとに `exists` を呼ぶとループ内クエリになるため、`id: { in }` で 1 クエリに畳む
 * - `findNames`: 一覧表示の「寄せ先の表示名」解決（`routes/siteTerms/termAliases.ts`）で使う。
 *   `findExistingIds` と同じく `id: { in }` の 1 クエリで、id → name の Map を返す
 */
export const TARGET_MASTER: Record<
  SiteTermKind,
  {
    /** エラーメッセージ・ダイアログ表示用の日本語ラベル */
    label: string;
    exists(db: Db, id: string): Promise<boolean>;
    findExistingIds(db: Db, ids: readonly string[]): Promise<Set<string>>;
    findNames(db: Db, ids: readonly string[]): Promise<Map<string, string>>;
  }
> = {
  workFormat: {
    label: '作品形式',
    async exists(db, id) {
      return (await db.contentType.findUnique({ where: { id }, select: { id: true } })) !== null;
    },
    async findExistingIds(db, ids) {
      const rows = await db.contentType.findMany({
        where: { id: { in: [...new Set(ids)] } },
        select: { id: true }
      });
      return new Set(rows.map((r) => r.id));
    },
    async findNames(db, ids) {
      const rows = await db.contentType.findMany({
        where: { id: { in: [...new Set(ids)] } },
        select: { id: true, name: true }
      });
      return new Map(rows.map((r) => [r.id, r.name]));
    }
  },
  ageRating: {
    label: 'レーティング',
    async exists(db, id) {
      return (await db.maturityRating.findUnique({ where: { id }, select: { id: true } })) !== null;
    },
    async findExistingIds(db, ids) {
      const rows = await db.maturityRating.findMany({
        where: { id: { in: [...new Set(ids)] } },
        select: { id: true }
      });
      return new Set(rows.map((r) => r.id));
    },
    async findNames(db, ids) {
      const rows = await db.maturityRating.findMany({
        where: { id: { in: [...new Set(ids)] } },
        select: { id: true, name: true }
      });
      return new Map(rows.map((r) => [r.id, r.name]));
    }
  }
};
