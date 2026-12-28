import type { Prisma } from '../prismaClient';

/**
 * 採録と作品を鍵 `(platformId, externalId)` で突き合わせる（**読むだけ**）。
 *
 * 両者に relation は無く、同じ値を持つ列同士の突き合わせなので Prisma の include では辿れない。
 * 作品鍵の OR 連鎖（`OR: [{ platformId, externalId }, ...]`）を組まないのは、SQLite の
 * 式深さ上限（1000）に数百件で当たるため。代わりに:
 *
 * - 一覧の絞り込み（`?linked=`）は生 SQL の JOIN 1本で「紐付け済み採録の id 集合」だけを取り、
 *   `id: { in / notIn }` に畳む（`findLinkedCollectedIds`）。結果の上界は**鍵を持つ作品数**で、
 *   採録の総数には依らない。数万件規模で SQLite の変数上限（32766）に当たる可能性は、採録に
 *   クォータが無い既知課題と同じ段で見直す
 * - ページ分（≤100 件）の `linkedContent` は `platformId IN` × `externalId IN` の 2 IN で superset を
 *   引き、NUL 区切りの鍵で Map を作って**完全一致だけ**採用する（`findLinkedContents`）
 *
 * **ゴミ箱（deletedAt 非 null）の作品も含める。** `@@unique([platformId, externalId])` は
 * deletedAt を見ないので、ゴミ箱の作品が鍵を握っている限り同じ鍵では作品を作れず attach も 409 になる。
 * 隠すと「未紐付けに見えるのに紐付けられない」採録ができる。deletedAt を添えて画面に伝える。
 */

/** `$queryRaw` と content さえあれば良い（PrismaClient / トランザクションクライアントのどちらでも受ける） */
type QueryableDb = Pick<Prisma.TransactionClient, '$queryRaw' | 'content'>;

/** 採録の鍵。`CollectedMetadata` の行をそのまま渡せる形 */
export interface CollectedKey {
  platformId: number;
  externalId: string;
}

/** 同じ鍵を持つ作品。deletedAt は DTO 側で ISO 文字列に落とす */
export interface LinkedContent {
  id: number;
  title: string;
  deletedAt: Date | null;
}

/**
 * 突き合わせ用の鍵。区切りに**値へ絶対に現れない文字**（NUL）を使う
 * （`purchases.ts` の batchKey と同じ理由。生のバイトではなくエスケープ表記で書く —
 * ソースに置くと git がバイナリ判定して差分が読めなくなる）。
 */
export function contentKey(platformId: number, externalId: string): string {
  return `${platformId}\0${externalId}`;
}

/**
 * ページ分の採録に対応する作品を引く。返る Map の鍵は `contentKey` で、
 * **渡した鍵に完全一致する作品だけ**が入る（superset の余りは捨てる）。
 * keys が空なら問い合わせない。
 */
export async function findLinkedContents(
  db: QueryableDb,
  keys: readonly CollectedKey[]
): Promise<Map<string, LinkedContent>> {
  const found = new Map<string, LinkedContent>();
  if (keys.length === 0) return found;

  const rows = await db.content.findMany({
    where: {
      platformId: { in: [...new Set(keys.map((k) => k.platformId))] },
      externalId: { in: [...new Set(keys.map((k) => k.externalId))] }
    },
    select: { id: true, title: true, platformId: true, externalId: true, deletedAt: true }
  });

  const wanted = new Set(keys.map((k) => contentKey(k.platformId, k.externalId)));
  for (const row of rows) {
    // where で非 null に絞っているが、列は nullable なので型上は落とせない
    if (row.platformId === null || row.externalId === null) continue;
    const key = contentKey(row.platformId, row.externalId);
    // 2 IN の superset には (P1, B) × (P2, A) のような無関係の組も混ざる。完全一致だけ採る
    if (wanted.has(key)) found.set(key, { id: row.id, title: row.title, deletedAt: row.deletedAt });
  }
  return found;
}

/** Map から1行分を引く。無ければ null（DTO の `linkedContent` の形に合わせる） */
export function linkedContentOf(
  found: ReadonlyMap<string, LinkedContent>,
  key: CollectedKey
): LinkedContent | null {
  return found.get(contentKey(key.platformId, key.externalId)) ?? null;
}

/**
 * 同じ鍵を持つ作品がある採録の id をすべて返す（`?linked=` の絞り込み用）。
 *
 * テーブル名・列名（`collected_metadata` / `contents` / `platform_id` / `external_id`）を
 * 文字列で持つため、schema の `@@map` を変えても型検査では捕まらない。
 * 退行は `inboxCollectedLinked.test.ts` が実 DB を叩いて止める。
 */
export async function findLinkedCollectedIds(db: QueryableDb): Promise<number[]> {
  const rows = await db.$queryRaw<{ id: unknown }[]>`
    SELECT cm.id
    FROM collected_metadata cm
    JOIN contents c ON c.platform_id = cm.platform_id AND c.external_id = cm.external_id`;
  // better-sqlite3 経由の整数は bigint に化ける経路がある（previewRemap.ts と同じ理由で明示的に落とす）
  return rows.map((r) => Number(r.id));
}
