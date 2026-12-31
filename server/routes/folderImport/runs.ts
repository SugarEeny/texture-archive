import type { Router } from 'express';
import { z } from 'zod';
import { asyncHandler } from '../../helpers/asyncHandler';
import {
  FOLDER_IMPORT_TASK_ID,
  FOLDER_IMPORT_TASK_LABELS
} from '../../helpers/folderImport/importDtoTypes';
import { SELECTED_WHERE } from '../../helpers/folderImport/importItemQueries';
import {
  getLatestRun,
  listRunFailures,
  previewFolderImport
} from '../../helpers/folderImport/importPreview';
import { openImportRoot } from '../../helpers/folderImport/importRoot';
import {
  countRunItems,
  discardRunRemainder,
  findLatestRun,
  FOLDER_IMPORT_STEP_COSTS,
  runFolderImport,
  type FolderImportRunRequest
} from '../../helpers/folderImport/runFolderImport';
import { HttpError } from '../../helpers/HttpError';
import { requireImportRoot, type FolderImportDeps } from './deps';
import { parseInput } from './params';

const startSchema = z.object({ expectedCount: z.number().int().min(1) }).strict();

/** 選んだものをまとめて取り込む。進捗と中止は `/background-tasks` 側 */
export function registerFolderImportRunRoutes(router: Router, deps: FolderImportDeps): void {
  const { db, dataDir, importDir, registry } = deps;

  const startTask = async (request: FolderImportRunRequest) => {
    const rootRealPath = await requireImportRoot(deps);
    return registry.start(
      {
        id: FOLDER_IMPORT_TASK_ID,
        label: FOLDER_IMPORT_TASK_LABELS.import,
        costs: FOLDER_IMPORT_STEP_COSTS
      },
      (ctx) => runFolderImport(ctx, { db, dataDir, importDir, rootRealPath }, request)
    );
  };
  const assertNotRunning = () => {
    if (registry.get(FOLDER_IMPORT_TASK_ID)?.status === 'running') {
      throw new HttpError(409, 'スキャンか取り込みが実行中です');
    }
  };
  /** 最後の取り込みに、その状態の件が残っているか */
  const requireRunWith = async (states: string[], message: string): Promise<number> => {
    const run = await findLatestRun(db);
    if (!run || (await countRunItems(db, run.id, states)) === 0) throw new HttpError(409, message);
    return run.id;
  };

  router.get(
    '/folder-import/preview',
    asyncHandler(async (_req, res) => {
      const root = await openImportRoot(importDir, dataDir);
      res.json(await previewFolderImport(db, dataDir, root.available && root.writable));
    })
  );

  router.get(
    '/folder-import/runs/latest',
    asyncHandler(async (_req, res) => {
      res.json({ run: await getLatestRun(db) });
    })
  );

  router.get(
    '/folder-import/runs/latest/failures',
    asyncHandler(async (_req, res) => {
      res.json({ rows: await listRunFailures(db) });
    })
  );

  router.post(
    '/folder-import/runs',
    asyncHandler(async (req, res) => {
      const { expectedCount } = parseInput(startSchema, req.body);
      assertNotRunning();
      const [remaining, selected] = await Promise.all([
        db.folderImportItem.count({ where: { state: { in: ['queued', 'running'] } } }),
        db.folderImportItem.count({ where: SELECTED_WHERE })
      ]);
      if (remaining > 0) {
        throw new HttpError(
          409,
          `途中の取り込みが ${remaining} 件残っています。再開するか、やめてから始めてください`
        );
      }
      if (selected !== expectedCount) {
        throw new HttpError(409, '取り込む件数が変わりました。確認の画面を開き直してください');
      }
      const task = await startTask({ kind: 'new', startedByUserId: req.user!.id });
      res.status(202).json({ task });
    })
  );

  router.post(
    '/folder-import/runs/resume',
    asyncHandler(async (_req, res) => {
      const runId = await requireRunWith(['queued'], '途中の取り込みはありません');
      res.status(202).json({ task: await startTask({ kind: 'resume', runId }) });
    })
  );

  router.post(
    '/folder-import/runs/retry-failed',
    asyncHandler(async (_req, res) => {
      const runId = await requireRunWith(['failed'], '失敗した件はありません');
      res.status(202).json({ task: await startTask({ kind: 'retry', runId }) });
    })
  );

  router.post(
    '/folder-import/runs/discard',
    asyncHandler(async (_req, res) => {
      assertNotRunning();
      res.json({ released: await discardRunRemainder(db) });
    })
  );
}
