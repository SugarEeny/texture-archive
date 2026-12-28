import { Router } from 'express';
import { z } from 'zod';
import type { PrismaClient } from '../../helpers/prismaClient';
import { asyncHandler } from '../../helpers/asyncHandler';
import { HttpError } from '../../helpers/HttpError';
import { isContentProcessing } from '../../helpers/isContentProcessing';
import { releaseColumnsForCreate } from '../../helpers/contents/releaseColumns';
import {
  createChildArticle,
  saveArticleBody
} from '../../helpers/contentArticle/articleVariantService';
import { rewriteCollectedArticlesRefs } from '../../helpers/contentArticle/collectedArticleRefs';
import { bodyField, collectedIdField, parseArticleBody, urlField } from './articleBodySchema';

const PROCESSING_MESSAGE = '作品がアップロード中です。完了するまで編集できません。';
const INVALID_MESSAGE = '記事の入力内容に不備があります';

const saveSchema = z.object({ body: bodyField, collectedId: collectedIdField.optional() });

const variantSchema = z.object({
  contentTypeId: z.string({ message: 'contentTypeId は文字列で指定してください' }),
  body: bodyField,
  label: z.string({ message: 'label は文字列で指定してください' }).nullable().optional(),
  url: urlField.optional(),
  releaseDate: z.string().nullable().optional(),
  releasedAt: z.string().nullable().optional(),
  collectedId: collectedIdField.optional()
});

/**
 * 記事（Content + .md）の本文保存と、子の記事の作成。メタ・読み取り・削除は既存の作品 API を使う。
 *
 * 認可はミドルウェアに任せる（視聴制限 = 単品ガード / 書き込み = writeGuard 既定の admin 限定）。
 * 採録由来なら保存・作成の後に本文の採録の参照（ta:images/n）を取り込み済みの束へ書き換える。
 */
export function createContentsArticleBodyRouter(db: PrismaClient, dataDir: string) {
  const router = Router();

  function parseId(raw: string | string[] | undefined): number {
    const id = Number(raw);
    if (!Number.isInteger(id)) throw new HttpError(400, '不正な作品 ID です');
    return id;
  }

  async function rejectIfProcessing(id: number): Promise<void> {
    if (await isContentProcessing(dataDir, id)) throw new HttpError(409, PROCESSING_MESSAGE);
  }

  /** 採録の存在確認。保存の前に行う（先に書くと、400 を返したのに本文だけ変わる） */
  async function requireCollected(collectedId: number): Promise<void> {
    const collected = await db.collectedMetadata.findUnique({
      where: { id: collectedId },
      select: { id: true }
    });
    if (!collected) throw new HttpError(400, '指定された採録が見つかりません');
  }

  router.put(
    '/contents/:id/article',
    asyncHandler(async (req, res) => {
      const id = parseId(req.params.id);
      const input = parseArticleBody(saveSchema, req.body, INVALID_MESSAGE);
      await rejectIfProcessing(id);
      if (input.collectedId !== undefined) await requireCollected(input.collectedId);
      await saveArticleBody(db, dataDir, id, input.body);
      // 採録由来の本体の記事: 保存の後に出所を覚える（記事でない作品は保存が 404 にするので、ここへは来ない）
      if (input.collectedId !== undefined) {
        await db.content.update({
          where: { id },
          data: { articleCollectedId: input.collectedId }
        });
      }
      const row = await db.content.findUnique({
        where: { id },
        select: { articleCollectedId: true }
      });
      if (row?.articleCollectedId != null) {
        await rewriteCollectedArticlesRefs(db, dataDir, row.articleCollectedId);
      }
      res.json({ success: true });
    })
  );

  router.post(
    '/contents/:id/variants',
    asyncHandler(async (req, res) => {
      const parentId = parseId(req.params.id);
      const input = parseArticleBody(variantSchema, req.body, INVALID_MESSAGE);
      // 他の形式はファイルのアップロードが要るので finalize を通す
      if (input.contentTypeId !== 'article') {
        throw new HttpError(400, 'この入口で作れるバリアントは article だけです');
      }
      const release = releaseColumnsForCreate(input);
      await rejectIfProcessing(parentId);
      // 採録の存在確認は作成の前（先に作ると、400 を返したのに行だけ残る）
      if (input.collectedId !== undefined) await requireCollected(input.collectedId);
      const created = await createChildArticle(db, dataDir, parentId, {
        body: input.body,
        label: input.label,
        url: input.url,
        releaseDate: release.releaseDate,
        releasedAt: release.releasedAt,
        collectedId: input.collectedId
      });
      if (input.collectedId !== undefined) {
        await rewriteCollectedArticlesRefs(db, dataDir, input.collectedId);
      }
      res.status(201).json({ id: created.id });
    })
  );

  return router;
}
