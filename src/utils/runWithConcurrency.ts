/**
 * 責務: 配列の各要素へ非同期タスクを、同時実行数を上限で絞りながらワーカープール方式で走らせる
 * 利用元: 属性タブの一括適用（予定。ページ属性の PUT を並列数を絞って順次投げる）
 * 依存: なし（純粋な非同期ユーティリティ）
 * 注意: チャンク分割の `Promise.all` ではない。1 件が遅くてもチャンク全体を待たせず、
 *       空いたワーカーへ次の要素を即座に割り当てる。例外は個々の結果へ畳んで返し、
 *       全体は reject しない（一括適用が「何件失敗したか」を数えられるようにするため）。
 */

export type ConcurrencyResult<T, R> =
  | { item: T; ok: true; value: R }
  | { item: T; ok: false; error: unknown };

export async function runWithConcurrency<T, R>(
  items: readonly T[],
  limit: number,
  task: (item: T, index: number) => Promise<R>,
  onProgress?: (done: number, total: number) => void
): Promise<ConcurrencyResult<T, R>[]> {
  const total = items.length;
  const results: ConcurrencyResult<T, R>[] = new Array(total);
  const workerCount = Math.max(1, Math.min(limit < 1 ? 1 : limit, total || 1));

  let nextIndex = 0;
  let done = 0;

  async function worker(): Promise<void> {
    while (nextIndex < total) {
      const index = nextIndex;
      nextIndex += 1;
      const item = items[index];
      try {
        const value = await task(item, index);
        results[index] = { item, ok: true, value };
      } catch (error) {
        results[index] = { item, ok: false, error };
      }
      done += 1;
      onProgress?.(done, total);
    }
  }

  await Promise.all(Array.from({ length: workerCount }, () => worker()));
  return results;
}
