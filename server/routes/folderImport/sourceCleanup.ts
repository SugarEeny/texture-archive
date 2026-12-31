import type { Router } from 'express';
import { z } from 'zod';
import { asyncHandler } from '../../helpers/asyncHandler';
import {
  FOLDER_IMPORT_TASK_ID,
  FOLDER_IMPORT_TASK_LABELS,
  SOURCE_COMPARE_MODES,
  type SourceCleanupDto
} from '../../helpers/folderImport/importDtoTypes';
import { findWriteProblem, openImportRoot } from '../../helpers/folderImport/importRoot';
import {
  runSourceDelete,
  SOURCE_DELETE_STEP_COSTS
} from '../../helpers/folderImport/runSourceDelete';
import {
  countDeletableItems,
  listCleanupScans,
  listKeptSources
} from '../../helpers/folderImport/sourceCleanupQueries';
import { HttpError } from '../../helpers/HttpError';
import { requireImportRoot, type FolderImportDeps } from './deps';
import { parseInput } from './params';

const startSchema = z
  .object({
    scanIds: z.array(z.number().int().positive()).min(1),
    /** 確認の画面に出した件数。変わっていれば始めない */
    expectedCount: z.number().int().min(1),
    compare: z.enum(SOURCE_COMPARE_MODES).default('full')
  })
  .strict();

/** 取り込み済みの元ファイルを消す。進捗と中止は `/background-tasks` 側 */
export function registerFolderImportSourceCleanupRoutes(
  router: Router,
  deps: FolderImportDeps
): void {
  const { db, dataDir, importDir, registry } = deps;

  router.get(
    '/folder-import/source-cleanup',
    asyncHandler(async (_req, res) => {
      const root = await openImportRoot(importDir, dataDir);
      const dto: SourceCleanupDto = {
        available: root.available,
        writeProblem: root.available ? await findWriteProblem(root.realPath) : null,
        scans: await listCleanupScans(db)
      };
      res.json(dto);
    })
  );

  router.get(
    '/folder-import/source-cleanup/kept',
    asyncHandler(async (_req, res) => {
      res.json({ rows: await listKeptSources(db) });
    })
  );

  router.post(
    '/folder-import/source-cleanup',
    asyncHandler(async (req, res) => {
      const { scanIds, expectedCount, compare } = parseInput(startSchema, req.body);
      const rootRealPath = await requireImportRoot(deps);
      if ((await findWriteProblem(rootRealPath)) === 'read-only') {
        throw new HttpError(
          409,
          '移行元が読み取り専用でつながっています。書き込み可につなぎ直してください'
        );
      }
      if ((await countDeletableItems(db, scanIds)) !== expectedCount) {
        throw new HttpError(409, '消せる件数が変わりました。画面を開き直してください');
      }
      const task = registry.start(
        {
          id: FOLDER_IMPORT_TASK_ID,
          label: FOLDER_IMPORT_TASK_LABELS.sourceDelete,
          costs: SOURCE_DELETE_STEP_COSTS
        },
        (ctx) =>
          runSourceDelete(ctx, { db, dataDir, importDir, rootRealPath }, { scanIds, compare })
      );
      res.status(202).json({ task });
    })
  );
}
