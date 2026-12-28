import { PrismaClient, Prisma } from '../../src/generated/prisma/client';
import { PrismaBetterSqlite3 } from '@prisma/adapter-better-sqlite3';
import { fillMatchKeys } from './matchKeyColumns';

export { Prisma };
export type { PrismaClient };

/**
 * 既定の取得結果から外す列（全体 omit）。`include: { plan: true }` のような入れ子でも効くので、
 * API 応答へ構造的に漏れない。型の上ではフィールドが残る点に注意（`omit` は全体設定）。
 * - 検索用の照合キー（`titleKey` / `nameKey` / `nameReadingKey`）: 読むときは生 SQL で読む
 * - 作品の紹介文（`content.description`）: 長文で一覧には要らない。作品詳細だけ `omit: { description: false }` で取る
 * - 金額（`subscriptionPlan.fee` / `currency`）: 要る所だけ `select` か
 *   `omit: { fee: false, currency: false }` で明示的に取る（server/helpers/subscriptionPlanDto.ts）
 */
const DEFAULT_OMIT = {
  content: { titleKey: true, description: true },
  creator: { nameKey: true },
  creatorAlias: { nameKey: true },
  publisher: { nameKey: true, nameReadingKey: true },
  publisherAlias: { nameKey: true },
  series: { titleKey: true },
  seriesAlias: { nameKey: true },
  tag: { titleKey: true },
  tagAlias: { nameKey: true },
  platform: { nameKey: true },
  subscriptionPlan: { fee: true, currency: true }
} as const;

/**
 * ドライバアダプタ（better-sqlite3）経由で PrismaClient を生成する。
 * url 例: `file:/abs/path/dev.db`。省略時は DATABASE_URL を使用。
 */
export function createDb(url: string = process.env.DATABASE_URL ?? ''): PrismaClient {
  const adapter = new PrismaBetterSqlite3({ url });
  // omit 付きの型は PrismaClient<{ omit }> になり既存の引数型と合わないため、素の PrismaClient として返す
  // 書き込み時に照合キーを自動で埋める（生 SQL は通らないので、そちらは呼び出し側で書く）
  return new PrismaClient({ adapter, omit: DEFAULT_OMIT }).$extends({
    query: {
      $allModels: {
        $allOperations({ model, operation, args, query }) {
          return query(fillMatchKeys(model, operation, args));
        }
      }
    }
  }) as unknown as PrismaClient;
}
