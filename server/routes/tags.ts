import { Router } from 'express';
import type { PrismaClient } from '../helpers/prismaClient';
import { createTagsSuggestionsRouter } from './tags/suggestions';
import { createTagsRemapRouter } from './tags/remap';
import { createTagsCrudRouter } from './tags/crud';
import { createTagsCatalogRouter } from './tags/catalog';
import { createTagsIconRouter } from './tags/icon';

/**
 * タグまわりのルータ束ね。
 *
 * サブルータはプレフィックスを付けずフルパス（`/tags/...` `/search-suggestions` 等）を
 * 宣言する（contents.ts / stats/index.ts と同じ流儀）。
 *
 * **登録順の約束: `/tags/:id` を持つ crud は必ず最後に置く。**
 * 今は crud が `POST /tags` と `PUT|DELETE /tags/:id` しか持たないため衝突しないが、
 * 将来 `GET /tags/:id` が生えると `GET /tags/aliases` のような非数値の固定パスまで
 * `:id` が飲み込む（Express 5 では `:id` に数値制約を書けない）。
 * これから足す `/tags/remap` `/tags/aliases` 等の固定パスのサブルータは、
 * crud より**先に** `router.use` すること。
 */
export function createTagsRouter(db: PrismaClient, dataDir: string) {
  const router = Router();
  router.use(createTagsSuggestionsRouter(db));
  // `/tags/remap` は非数値の固定パス。crud より先に置かないと将来 `/tags/:id` に飲まれる
  router.use(createTagsRemapRouter(db, dataDir));
  router.use(createTagsIconRouter(db, dataDir));
  router.use(createTagsCatalogRouter(db));
  router.use(createTagsCrudRouter(db, dataDir));
  return router;
}
