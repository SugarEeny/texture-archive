import type { PrismaClient } from './prismaClient';

/**
 * 閲覧時に `Content.accessedAt` だけを更新する。
 *
 * **`db.content.update` を使ってはいけない**: schema の `updatedAt` は `@updatedAt` なので連動して
 * 現在時刻に化ける。`updatedAt` は `routes/contents/page.ts` の ETag と `mediaApi` の `?v=`
 * （キャッシュバスト）の根拠なので、作品を開くたびに全ページのブラウザキャッシュが無効化されて
 * 304 が返らなくなる。ソート軸「更新日」も「最後に見た順」に化ける。
 *
 * 書き込み先を root（`parentContentId ?? id`）にしているのは、一覧・ダッシュボードが
 * `filterBuilder` の `parentContentId: null` で本体行しか返さないため。バリアントを開いた場合も
 * 親を浮上させないと「最近アクセスした作品」に出てこない。
 */
export async function touchAccessedAt(db: PrismaClient, contentId: number): Promise<void> {
  // accessed_at / updated_at は TEXT 型で '2026-08-12T09:36:33.148+00:00' 形式で入っている。
  // Date や epoch をそのままバインドすると書式が混ざり、範囲比較とソートが壊れる
  const iso = new Date().toISOString().replace('Z', '+00:00');
  await db.$executeRaw`
    UPDATE contents SET accessed_at = ${iso}
    WHERE id = (SELECT COALESCE(parent_content_id, id) FROM contents WHERE id = ${contentId})
  `;
}
