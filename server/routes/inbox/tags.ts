import type { Router } from 'express';
import { z } from 'zod';
import { asyncHandler } from '../../helpers/asyncHandler';
import { HttpError } from '../../helpers/HttpError';
import { shortTextField } from '../../helpers/inbox/schemaFields';
import {
  aliasTags,
  registerTags,
  setTagsHidden,
  splitTags
} from '../../helpers/inbox/tags/applyTagDecision';
import { loadTagInbox, loadTagUsage } from '../../helpers/inbox/tags/loadTagInbox';
import {
  TAG_NAMES_LIMIT,
  TAG_PARENTS_LIMIT,
  TAG_SPLIT_TARGETS_LIMIT,
  type TagInboxResponse
} from '../../helpers/inbox/tags/tagInboxDtoTypes';
import { logger } from '../../helpers/logger';
import type { PrismaClient } from '../../helpers/prismaClient';
import { invalidateStatsCache } from '../../helpers/stats/statsCache';

/**
 * 採録に出てくる未登録のタグをさばく口（`/inbox/tags`。`apiScopeRules/inboxRules.ts`）。
 *
 * - `GET /inbox/tags`: 一覧（「出さない」も含む。絞り込みは画面）
 * - `POST /inbox/tags/usage`: 選んだタグを付ける作品の数と、採録の例。**何も書かない**（名前が多いので POST）
 * - `POST /inbox/tags/{register,alias}`: 登録 / 既存のタグの別名にして、採録に持つ作品へも付ける
 * - `POST /inbox/tags/split`: `キャラA(制服)` を 2 つのタグに分け、採録に持つ作品へも付ける。別名は作らない
 * - `POST /inbox/tags/hide`: 一覧に出さない / また出す
 */

const names = z
  .array(shortTextField('names[]'))
  .min(1)
  .max(TAG_NAMES_LIMIT, { message: `一度に選べるのは ${TAG_NAMES_LIMIT} 件までです` })
  .transform((list) => [...new Set(list)]);

const tagId = z.number().int().positive();

/** 分けるときは、作るタグの名前（1 件につき 2 つ程度）も合わせて数える */
const USAGE_NAMES_LIMIT = TAG_NAMES_LIMIT * 3;
const usageSchema = z
  .object({ names: z.array(shortTextField('names[]')).min(1).max(USAGE_NAMES_LIMIT) })
  .strict();
const registerSchema = z
  .object({
    names,
    categoryId: z.number().int().positive().nullable().default(null),
    adult: z.boolean().default(false),
    parentIds: z
      .array(tagId)
      .max(TAG_PARENTS_LIMIT, { message: `親タグは ${TAG_PARENTS_LIMIT} 個までです` })
      .default([])
      .transform((list) => [...new Set(list)]),
    primaryParentId: tagId.nullable().default(null)
  })
  .strict()
  .refine((b) => b.primaryParentId === null || b.parentIds.includes(b.primaryParentId), {
    message: '主の親は、親タグの中から選んでください'
  });
const aliasSchema = z.object({ names, tagId }).strict();
const isUnique = (list: readonly unknown[]) => new Set(list).size === list.length;
const tooMany = { message: `一度に選べるのは ${TAG_NAMES_LIMIT} 件までです` };

const splitSchema = z
  .object({
    splits: z
      .array(
        z
          .object({
            name: shortTextField('splits[].name'),
            tagIds: z.array(tagId).refine(isUnique),
            newNames: z.array(shortTextField('splits[].newNames[]')).refine(isUnique)
          })
          .strict()
          .refine(
            ({ tagIds, newNames }) => {
              const count = tagIds.length + newNames.length;
              return count >= 2 && count <= TAG_SPLIT_TARGETS_LIMIT;
            },
            { message: `分ける先は 2 個から ${TAG_SPLIT_TARGETS_LIMIT} 個までです` }
          )
      )
      .min(1)
      .max(TAG_NAMES_LIMIT, tooMany),
    newTags: z
      .array(
        z
          .object({
            name: shortTextField('newTags[].name'),
            categoryId: z.number().int().positive().nullable(),
            adult: z.boolean()
          })
          .strict()
      )
      .max(TAG_NAMES_LIMIT * 2, tooMany)
  })
  .strict()
  // 分ける名前そのもののタグを作ると、そちらが先に当たって分かれなくなるので、重ねない
  .refine((b) => isUnique([...b.splits, ...b.newTags].map(({ name }) => name)), {
    message: '同じ名前が 2 回指定されています'
  })
  .refine(
    ({ splits, newTags }) => {
      const used = new Set(splits.flatMap((split) => split.newNames));
      return used.size === newTags.length && newTags.every(({ name }) => used.has(name));
    },
    { message: '新しく作るタグの指定が、分ける先と合っていません' }
  );
const hideSchema = z.object({ names, hidden: z.boolean() }).strict();

function parse<T extends z.ZodType>(schema: T, body: unknown): z.infer<T> {
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    throw new HttpError(400, '指定が正しくありません', { issues: parsed.error.issues });
  }
  return parsed.data;
}

export function registerTagInboxRoutes(router: Router, db: PrismaClient) {
  router.get(
    '/inbox/tags',
    asyncHandler(async (_req, res) => {
      const body: TagInboxResponse = { items: await loadTagInbox(db) };
      res.json(body);
    })
  );

  router.post(
    '/inbox/tags/usage',
    asyncHandler(async (req, res) => {
      res.json(await loadTagUsage(db, parse(usageSchema, req.body).names));
    })
  );

  router.post(
    '/inbox/tags/register',
    asyncHandler(async (req, res) => {
      const { names, ...options } = parse(registerSchema, req.body);
      const result = await registerTags(db, names, options);
      // 統計は固定キーで全ユーザー共有のため、捨てないとタグ別の件数が古いまま残る
      invalidateStatsCache('library');
      logger.info('inbox/tags', 'Registered collected tags', { ...result });
      res.json(result);
    })
  );

  router.post(
    '/inbox/tags/alias',
    asyncHandler(async (req, res) => {
      const { names, tagId } = parse(aliasSchema, req.body);
      const result = await aliasTags(db, names, tagId);
      invalidateStatsCache('library');
      logger.info('inbox/tags', 'Added collected tags as aliases', { tagId, ...result });
      res.json(result);
    })
  );

  router.post(
    '/inbox/tags/split',
    asyncHandler(async (req, res) => {
      const result = await splitTags(db, parse(splitSchema, req.body));
      invalidateStatsCache('library');
      logger.info('inbox/tags', 'Split collected tags', { ...result });
      res.json(result);
    })
  );

  router.post(
    '/inbox/tags/hide',
    asyncHandler(async (req, res) => {
      const { names, hidden } = parse(hideSchema, req.body);
      await setTagsHidden(db, names, hidden);
      res.json({ success: true });
    })
  );
}
