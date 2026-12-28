import type { PrismaClient } from '../prismaClient';
import { buildTitleStem } from './titleStem';

/**
 * タイトル照合用の軽量索引。プロセス内に1本だけ持つ。
 *
 * 載せるのは**照合に必要な最小列だけ**。クレジットやタグといった「引き継ぐ値」は
 * ここに入れない（`loadCarryoverValues` が上位数件ぶんだけ都度引く）。値まで抱えると
 * 10万作品規模でメモリが破綻するうえ、直前に編集したタグが古いまま引き継がれる。
 *
 * `maturityRatingId` を持たせているのは、**視聴制限をリクエストごとに適用する**ため。
 * キャッシュは全ユーザーで共有されるので、制限を掛けた後の結果を載せてはいけない
 * （`server/helpers/stats/statsCache.ts` と同じ分担）。
 */
export interface TitleIndexRow {
  id: number;
  title: string;
  /** 巻数・記号を落とした照合用の幹 */
  stem: string;
  thumbnailPath: string | null;
  maturityRatingId: string | null;
  createdAt: Date;
}

export interface TitleIndex {
  rows: TitleIndexRow[];
  /** 幹 → 行番号（rows のインデックス）。巻数違いを O(1) で引くための逆引き */
  byStem: Map<string, number[]>;
}

/**
 * 鮮度の上限。明示的な無効化（作品の登録・更新・削除）が主で、TTL は
 * 無効化を呼び忘れた経路があっても最後には追いつくための保険。
 */
export const TITLE_INDEX_TTL_MS = 60_000;

let cached: { value: TitleIndex; expiresAt: number } | null = null;
let inFlight: Promise<TitleIndex> | null = null;

/**
 * 索引を返す。既にあれば使い回し、無ければ全件走査する。
 *
 * 同時アクセスで走査が重複しないよう in-flight を共有する。クリアは解決コールバック内で
 * 行う（`.finally` 等の別チェーンに載せると呼び出し側の await 再開より1マイクロタスク
 * 遅れ、その隙に古い Promise が返る。storage/usage/cache.ts と同じ理由）。
 */
export function getTitleIndex(db: PrismaClient): Promise<TitleIndex> {
  if (cached && cached.expiresAt > Date.now()) return Promise.resolve(cached.value);
  cached = null;
  if (inFlight) return inFlight;

  let promise: Promise<TitleIndex> | null = null;
  const clear = (): void => {
    if (inFlight === promise) inFlight = null;
  };
  promise = loadIndex(db).then(
    (value) => {
      cached = { value, expiresAt: Date.now() + TITLE_INDEX_TTL_MS };
      clear();
      return value;
    },
    (err: unknown) => {
      // 失敗はキャッシュしない（次のリクエストで再挑戦させる）
      clear();
      throw err;
    }
  );
  inFlight = promise;
  return promise;
}

/**
 * 作品の登録・更新・削除の直後に呼ぶ。次のアクセスで作り直される。
 *
 * TTL 任せにしないのは、主用途が「1巻を登録した直後に2巻を登録する」だから。
 * 無効化しないと最大 TTL のあいだ直前の巻が候補に出ない。
 */
export function invalidateTitleIndexCache(): void {
  cached = null;
  inFlight = null;
}

export function resetTitleIndexCacheForTest(): void {
  invalidateTitleIndexCache();
}

async function loadIndex(db: PrismaClient): Promise<TitleIndex> {
  // バリアント子（parentContentId != null）と削除済みは一覧に出ないので索引にも載せない。
  // この2条件は視聴制限と違いユーザーに依らないので、キャッシュに含めてよい
  const rows = await db.content.findMany({
    where: { deletedAt: null, parentContentId: null },
    select: {
      id: true,
      title: true,
      thumbnailPath: true,
      maturityRatingId: true,
      createdAt: true
    }
  });

  const indexRows: TitleIndexRow[] = [];
  const byStem = new Map<string, number[]>();
  for (const row of rows) {
    const stem = buildTitleStem(row.title);
    if (!stem) continue;
    const position = indexRows.length;
    indexRows.push({ ...row, stem });
    const bucket = byStem.get(stem);
    if (bucket) bucket.push(position);
    else byStem.set(stem, [position]);
  }
  return { rows: indexRows, byStem };
}
