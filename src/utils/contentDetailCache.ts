/**
 * 責務: 作品詳細（`GET /api/contents/:id`）の取得を同一 ID で1本に束ねる
 * 利用元: ダッシュボードの単体作品ウィジェット / その設定欄（同じ作品を同時に必要とする）
 * 依存: api.getContent
 * 注意: **in-flight の共有だけで、結果は保持しない**。作品は編集され得るので、
 *       持ち続けると詳細ページで直した内容がダッシュボードに反映されない。
 *       同じ規約（client-swr-dedup）に沿う useWidgetContents / viewerSettingsCache は
 *       それぞれ TTL キャッシュ / 値のキャッシュを持つが、ここは目的が「同時に走る
 *       2本を1本にする」ことだけなので、解決した時点で捨てる。
 */
import { api } from '../services/api';
import type { ContentDetail } from '../types/ui';

const inflight = new Map<number, Promise<ContentDetail>>();

/**
 * 作品詳細を取る。同じ ID の取得が走っている間はその Promise を返す。
 *
 * 固定表示のウィジェットを選択して設定ドロワーを開くと、ウィジェット本体と設定欄が
 * それぞれ同じ作品を要求する。素で叩くと同じ GET が2本並ぶ。
 */
export function fetchContentDetail(id: number): Promise<ContentDetail> {
  const existing = inflight.get(id);
  if (existing) return existing;

  const promise = api.getContent(id);
  inflight.set(id, promise);
  // 成否どちらでも畳む（失敗を握って再試行できなくしない）。ここで reject を受けることで
  // unhandled rejection も防ぐ — 呼び出し側は元の promise に自分の catch を張る
  const drop = () => {
    if (inflight.get(id) === promise) inflight.delete(id);
  };
  promise.then(drop, drop);
  return promise;
}

/** テスト専用: in-flight を破棄する（消費側テストの beforeEach でも呼ぶこと） */
export function resetContentDetailCacheForTest(): void {
  inflight.clear();
}
