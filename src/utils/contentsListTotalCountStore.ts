/**
 * 責務: 作品一覧がいま何件に絞られているかを、ヘッダー側（統合ドロワー）へ渡すだけの最小ストア
 * 発行元: ContentsPage（useInfiniteContents の totalCount）
 * 購読元: ContentsControlButton → ContentsControlDrawer のヘッダー表示
 * 注意: 一覧とヘッダーは兄弟（AppLayout の別スロット）で props を渡せないため、
 *       contentsViewStore と同じモジュールレベルストア方式で橋渡しする。
 *       件数取得のためだけに GET /api/contents/count を別途叩くのをやめた代わりの経路。
 */
let listeners = new Set<() => void>();
let value: number | null = null;

export function subscribeContentsListTotalCount(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getContentsListTotalCount(): number | null {
  return value;
}

export function setContentsListTotalCount(next: number | null): void {
  if (next === value) return;
  value = next;
  for (const listener of listeners) listener();
}

/** テスト専用: モジュールレベルの状態を初期化する */
export function resetContentsListTotalCountForTest(): void {
  listeners = new Set();
  value = null;
}
