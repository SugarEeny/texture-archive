import type { Router } from 'express';
import { z } from 'zod';
import { asyncHandler } from '../../helpers/asyncHandler';
import {
  chooseImportTarget,
  decideImportItems,
  newOwnerSchema,
  registerImportItemsAsNew,
  searchImportTargets,
  selectAllImportItems
} from '../../helpers/folderImport/importDecisions';
import {
  confirmVariantProposals,
  saveArrangement
} from '../../helpers/folderImport/arrangementDecisions';
import {
  FOLDER_IMPORT_TASK_ID,
  FOLDER_IMPORT_TASK_LABELS
} from '../../helpers/folderImport/importDtoTypes';
import { HttpError } from '../../helpers/HttpError';
import type { FolderImportDeps } from './deps';
import { parseInput, parseItemId } from './params';

/** 1 回に受ける件数。もっと多いときは区分でまとめて指定する（SQLite の変数の上限に当てない） */
const idsSchema = z.array(z.number().int().positive()).min(1).max(1000);
const scopeFields = {
  q: z.string().max(200).optional(),
  scanId: z.number().int().positive().optional()
};
const refId = z.number().int().positive().nullable();
const count = z.number().int().min(0).optional();

const selectAllSchema = z
  .object({ ...scopeFields, kind: z.enum(['id', 'title']), selected: z.boolean() })
  .strict();
const decideSchema = z
  .object({ ids: idsSchema, decision: z.enum(['target', 'none', 'skip']) })
  .strict();
const targetSchema = z
  .object({ contentId: refId, collectedId: refId })
  .strict()
  .refine((v) => v.contentId !== null || v.collectedId !== null, '相手を指定してください');
const registerNewSchema = z
  .object({
    selection: z.union([
      z.object({ ids: idsSchema }).strict(),
      z.object({ ...scopeFields, kind: z.enum(['waiting', 'none']) }).strict()
    ]),
    expected: z.object({ waiting: count, none: count, similar: count, title: count }).strict(),
    owner: newOwnerSchema,
    titles: z
      .array(
        z.object({ id: z.number().int().positive(), title: z.string().trim().min(1).max(500) })
      )
      .max(5000)
      .default([])
  })
  .strict();

const confirmVariantsSchema = z
  .object({
    ...scopeFields,
    kind: z.enum(['id', 'title']),
    expected: z.number().int().positive()
  })
  .strict();
const memberId = z.number().int().positive();
const arrangementSchema = z
  .object({
    members: z
      .array(
        z.discriminatedUnion('role', [
          z.object({ id: memberId, role: z.enum(['main', 'page', 'excluded']) }).strict(),
          z
            .object({
              id: memberId,
              role: z.literal('variant'),
              label: z.string().trim().min(1, 'バリアントの名前を入れてください').max(100)
            })
            .strict()
        ])
      )
      .min(2)
      .max(1000),
    target: targetSchema.optional()
  })
  .strict()
  .refine(
    ({ members }) => members.filter(({ role }) => role === 'main').length === 1,
    '本体を 1 つ選んでください'
  );

/** 照合の結果に対する、人の決定。ここではまだ何も取り込まない */
export function registerFolderImportDecisionRoutes(
  router: Router,
  { db, registry }: FolderImportDeps
): void {
  /**
   * 走査・照合は、始めに読んだ構成と決定を元に保存する。その間に変えると上書きされてしまう。
   * 元ファイルの削除中は、「取り込まない」にした件を消してしまわないように止める
   */
  const assertNotMatching = () => {
    const task = registry.get(FOLDER_IMPORT_TASK_ID);
    if (task?.status === 'running' && task.label !== FOLDER_IMPORT_TASK_LABELS.import) {
      throw new HttpError(
        409,
        'スキャン・照合・元ファイルの削除が終わってから、もう一度選んでください'
      );
    }
  };

  router.post(
    '/folder-import/items/select-all',
    asyncHandler(async (req, res) => {
      const input = parseInput(selectAllSchema, req.body);
      assertNotMatching();
      res.json({ changed: await selectAllImportItems(db, input) });
    })
  );

  router.post(
    '/folder-import/items/decide',
    asyncHandler(async (req, res) => {
      const { ids, decision } = parseInput(decideSchema, req.body);
      assertNotMatching();
      res.json({ changed: await decideImportItems(db, ids, decision) });
    })
  );

  router.post(
    '/folder-import/items/register-new',
    asyncHandler(async (req, res) => {
      const input = parseInput(registerNewSchema, req.body);
      assertNotMatching();
      res.json({ changed: await registerImportItemsAsNew(db, input) });
    })
  );

  router.post(
    '/folder-import/items/confirm-variants',
    asyncHandler(async (req, res) => {
      const input = parseInput(confirmVariantsSchema, req.body);
      assertNotMatching();
      res.json({ changed: await confirmVariantProposals(db, input) });
    })
  );

  router.post(
    '/folder-import/items/:id/arrangement',
    asyncHandler(async (req, res) => {
      const input = parseInput(arrangementSchema, req.body);
      assertNotMatching();
      res.json({ item: await saveArrangement(db, parseItemId(req.params.id), input) });
    })
  );

  router.post(
    '/folder-import/items/:id/target',
    asyncHandler(async (req, res) => {
      const ref = parseInput(targetSchema, req.body);
      assertNotMatching();
      res.json({ item: await chooseImportTarget(db, parseItemId(req.params.id), ref) });
    })
  );

  router.get(
    '/folder-import/items/:id/targets',
    asyncHandler(async (req, res) => {
      const q = typeof req.query.q === 'string' ? req.query.q : '';
      res.json({ targets: await searchImportTargets(db, parseItemId(req.params.id), q) });
    })
  );
}
