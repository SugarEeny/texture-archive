import express, { type Express } from 'express';
import { ARTICLE_BODY_MAX } from './contentArticle/articleLimits';

/**
 * 既定（100kb）より大きい JSON を受ける口だけ、パス限定で上限を上げる。
 *
 * **グローバルの `express.json()` より前に呼ぶこと** — 後ろだと先に走る 100kb 側が
 * 読み切って 413 になる（実測で確認済み。`server/test/inboxBodyLimit.test.ts`）。先に置けば
 * こちらが body を消費し、グローバル側は body 済みとして素通りする。上限超過は errorHandler が
 * 413 で返す。
 */

/** JSON の `\uXXXX` で 1 文字が取りうる最大のバイト数（上限を本文の文字数から見積もる時の最悪値） */
export const JSON_ESCAPE_BYTES_PER_CHAR = 6;

/**
 * 採録の投函。サムネイル画像の base64（最大 COLLECTED_LIMITS.thumbnailBase64 文字）と
 * 記事本文（ARTICLE_BODY_MAX 文字、日本語の UTF-8 で 1 文字 3 バイト）を足しても収まる大きさ。
 * 2 MiB では両方を最大で運ぶと収まらない（server/test/inboxBodyLimit.test.ts で固定）
 */
export const INBOX_JSON_LIMIT_BYTES = 3 * 1024 * 1024;

/**
 * プラン一覧の投函（`POST /api/inbox/plans`）。プランごとのバナー画像の base64 を最大 50 件運ぶ
 * （1 枚 1 MiB・base64 で約 1.4 MB の上限が 50 枚）ので、3 MiB では足りない。この口だけ 16 MiB。
 * 実運用の一覧は数件・画像は数十 KB で、上限は「全部が大きい最悪」を 413 で止める線
 */
export const INBOX_PLANS_JSON_LIMIT_BYTES = 16 * 1024 * 1024;

/**
 * クリエイターのプロフィールの投函（`POST /api/inbox/creator-profiles`）。アイコンとカバーの base64
 * （各 COLLECTED_LIMITS.profileImageBase64 = 14M 字）+ 説明 5,000 字 + リンク 30 件 × 2,000 字を、
 * JSON のエスケープ最悪（1 文字 6 バイト）で見積もると約 27.1 MiB。余裕を見て 32 MiB
 * （server/test/inboxBodyLimit.test.ts で最悪見積り以上であることを固定）
 */
export const INBOX_CREATOR_PROFILES_JSON_LIMIT_BYTES = 32 * 1024 * 1024;

/**
 * パブリッシャーのプロフィールの投函（`POST /api/inbox/publisher-profiles`）。アイコンの base64
 * （COLLECTED_LIMITS.profileImageBase64 = 14M 字 ≒ 13.4 MiB）が共通の 3 MiB に収まらないので、この口だけ 16 MiB
 */
export const INBOX_PUBLISHER_PROFILES_JSON_LIMIT_BYTES = 16 * 1024 * 1024;

/** 記事の作成・更新と、紹介文を運ぶ作品の作成・更新。本文の上限（文字数）を最悪のバイト数で包める大きさ */
export const ARTICLE_JSON_LIMIT_BYTES = Math.max(
  2 * 1024 * 1024,
  ARTICLE_BODY_MAX * JSON_ESCAPE_BYTES_PER_CHAR + 64 * 1024
);

/**
 * マスタ CSV の、選んだ行だけの書き出し（`POST /api/master-csv/:kind/export`）。画面で絞り込んだ
 * 行の ID を全部運ぶので、2 万件あたりで既定の 100kb を超える。1 MiB なら 10 万件まで届く
 */
export const MASTER_CSV_EXPORT_JSON_LIMIT_BYTES = 1024 * 1024;

export function mountJsonParsers(app: Express): void {
  // /api/inbox より前に置く（先に body を消費した側が勝つ。後ろだと 3 MiB 側が先に 413 にする）
  app.use('/api/inbox/plans', express.json({ limit: INBOX_PLANS_JSON_LIMIT_BYTES }));
  app.use(
    '/api/inbox/creator-profiles',
    express.json({ limit: INBOX_CREATOR_PROFILES_JSON_LIMIT_BYTES })
  );
  app.use(
    '/api/inbox/publisher-profiles',
    express.json({ limit: INBOX_PUBLISHER_PROFILES_JSON_LIMIT_BYTES })
  );
  app.use('/api/inbox', express.json({ limit: INBOX_JSON_LIMIT_BYTES }));
  app.use('/api/master-csv', express.json({ limit: MASTER_CSV_EXPORT_JSON_LIMIT_BYTES }));
  const articleJson = express.json({ limit: ARTICLE_JSON_LIMIT_BYTES });
  // 記事ファイル（.md）の本文保存と子の記事の作成。:id/variants はこの 2 つの入口だけに効かせる
  app.put('/api/contents/:id/article', articleJson);
  app.post('/api/contents/:id/variants', articleJson);
  // 紹介文（Content.description）は記事本文と同じ上限。/api/contents の配下全体には広げない
  app.post('/api/contents', articleJson);
  app.put('/api/contents/:id', articleJson);
}
