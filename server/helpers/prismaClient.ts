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
 * better-sqlite3 に同梱の SQLite が 1 文で受け取れる変数の数。
 * `PRAGMA compile_options` の MAX_VARIABLE_NUMBER と同じ値で、`prismaClient.test.ts` が見張る
 */
export const SQLITE_MAX_BIND_VALUES = 32766;

/**
 * 変数の上限を Prisma に伝えるアダプタ。
 *
 * 標準のアダプタは上限を申告せず、Prisma は 999 と見なす。すると分割できない読み込み
 * （関連に `orderBy` / `take` が付くもの、`count`、`notIn` など）が約 1,000 件から P2029 で落ちる。
 * `supportsRelationJoins` は、申告しないときの既定と同じ false
 */
class SqliteAdapter extends PrismaBetterSqlite3 {
  async connect() {
    const connection = await super.connect();
    return Object.assign(connection, {
      getConnectionInfo: () => ({
        maxBindValues: SQLITE_MAX_BIND_VALUES,
        supportsRelationJoins: false
      })
    });
  }
}

/**
 * ドライバアダプタ（better-sqlite3）経由で PrismaClient を生成する。
 * url 例: `file:/abs/path/dev.db`。省略時は DATABASE_URL を使用。
 */
export function createDb(url: string = process.env.DATABASE_URL ?? ''): PrismaClient {
  const adapter = new SqliteAdapter({ url });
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
