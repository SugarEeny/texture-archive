import type { Router } from 'express';
import { z } from 'zod';
import { asyncHandler } from '../../helpers/asyncHandler';
import { HttpError } from '../../helpers/HttpError';
import {
  getImportItemDetail,
  readImportItemSample
} from '../../helpers/folderImport/importItemDetail';
import {
  IMPORT_FILTER_KINDS,
  IMPORT_SORTS,
  listImportItems
} from '../../helpers/folderImport/importItemQueries';
import { listWaitingIds } from '../../helpers/folderImport/waitingIds';
import { requireImportRoot, type FolderImportDeps } from './deps';
import { parseInput, parseItemId } from './params';

const scopeQuerySchema = z.object({
  q: z.string().max(200).optional(),
  scanId: z.coerce.number().int().positive().optional()
});
const listQuerySchema = scopeQuerySchema.extend({
  kind: z.enum(IMPORT_FILTER_KINDS).default('all'),
  sort: z.enum(IMPORT_SORTS).default('path'),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(100)
});

export function registerFolderImportItemRoutes(router: Router, deps: FolderImportDeps): void {
  const { db } = deps;

  router.get(
    '/folder-import/items',
    asyncHandler(async (req, res) => {
      res.json(await listImportItems(db, parseInput(listQuerySchema, req.query)));
    })
  );

  router.get(
    '/folder-import/waiting-ids',
    asyncHandler(async (req, res) => {
      res.json({ rows: await listWaitingIds(db, parseInput(scopeQuerySchema, req.query)) });
    })
  );

  router.get(
    '/folder-import/items/:id',
    asyncHandler(async (req, res) => {
      const root = await requireImportRoot(deps);
      res.json(await getImportItemDetail(db, root, parseItemId(req.params.id)));
    })
  );

  router.get(
    '/folder-import/items/:id/samples/:index',
    asyncHandler(async (req, res) => {
      const index = Number(req.params.index);
      if (!Number.isInteger(index) || index < 0) throw new HttpError(400, '番号が不正です');
      const root = await requireImportRoot(deps);
      const image = await readImportItemSample(db, root, parseItemId(req.params.id), index);
      res.type('image/webp').set('Cache-Control', 'private, max-age=300').send(image);
    })
  );
}
