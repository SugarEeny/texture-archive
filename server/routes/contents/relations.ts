import { Router, type Request, type Response } from 'express';
import type { PrismaClient } from '../../helpers/prismaClient';
import { asyncHandler } from '../../helpers/asyncHandler';
import { HttpError } from '../../helpers/HttpError';
import { requireUserId } from '../../helpers/requestUser';
import { requireScope } from '../../middleware/accessScope';
import { loadRelationsPayload } from '../../helpers/contentRelations/loadRelationsPayload';
import {
  parseRelationBody,
  relationInputSchema,
  relationPatchSchema
} from '../../helpers/contentRelations/relationSchema';
import {
  addRelation,
  removeRelation,
  updateRelation
} from '../../helpers/contentRelations/relationWrite';

/** 関連付けの追加・変更・削除。どれも書き込み後の relations + nextWork を返す（認可は writeGuard） */
export function createContentsRelationsRouter(db: PrismaClient) {
  const router = Router();

  function parseId(raw: string | string[] | undefined): number {
    const id = Number(raw);
    if (!Number.isInteger(id)) throw new HttpError(404, 'Not found');
    return id;
  }

  async function respond(req: Request, res: Response, contentId: number, status = 200) {
    const payload = await loadRelationsPayload(
      db,
      contentId,
      requireScope(req),
      requireUserId(req)
    );
    res.status(status).json(payload);
  }

  router.post(
    '/contents/:id/relations',
    asyncHandler(async (req, res) => {
      const id = parseId(req.params.id);
      const input = parseRelationBody(relationInputSchema, req.body);
      await db.$transaction((tx) => addRelation(tx, id, input));
      await respond(req, res, id, 201);
    })
  );

  router.patch(
    '/contents/:id/relations/:relationId',
    asyncHandler(async (req, res) => {
      const id = parseId(req.params.id);
      const relationId = parseId(req.params.relationId);
      const patch = parseRelationBody(relationPatchSchema, req.body);
      await db.$transaction((tx) => updateRelation(tx, id, relationId, patch));
      await respond(req, res, id);
    })
  );

  router.delete(
    '/contents/:id/relations/:relationId',
    asyncHandler(async (req, res) => {
      const id = parseId(req.params.id);
      const relationId = parseId(req.params.relationId);
      await db.$transaction((tx) => removeRelation(tx, id, relationId));
      await respond(req, res, id);
    })
  );

  return router;
}
