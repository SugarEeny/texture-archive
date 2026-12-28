import type { Router } from 'express';
import type { PrismaClient } from '../../helpers/prismaClient';
import { asyncHandler } from '../../helpers/asyncHandler';
import { HttpError } from '../../helpers/HttpError';
import { mapPrismaError } from '../../helpers/prismaErrorHandler';
import { rememberRoleAliases } from '../../helpers/creatorRoles/rememberRoleAliases';
import {
  ROLE_ALIAS_SELECT,
  rememberSchema,
  roleAliasCreateSchema,
  roleAliasUpdateSchema,
  toRoleAliasDto
} from './schemas';

const PRISMA_MESSAGES = {
  duplicate: '同じプラットフォームに同じ表記の対応が既にあります',
  // 事前確認（assert*Exists）で 400 に写しているので、ここへ来るのは競合した時だけ
  fkConflict: '未登録のプラットフォームまたは役割です'
};

/** 数値以外の :id は存在しない行と同じ扱い（404）。inbox の parseCollectedId と同じ */
function parseAliasId(raw: string): number | null {
  return /^\d+$/.test(raw) ? Number(raw) : null;
}

/** `?platformId=` は任意。あれば正の整数のみ（それ以外は 400。無指定と黙って同一視しない） */
function parsePlatformIdQuery(raw: unknown): number | undefined {
  if (raw === undefined) return undefined;
  if (typeof raw === 'string' && /^[1-9]\d*$/.test(raw)) return Number(raw);
  throw new HttpError(400, 'platformId は正の整数で指定してください');
}

/**
 * 未登録の platform / creatorType は**作らず** 400 で突き返す（`resolvePlatformId` と同じ姿勢 —
 * マスタを増やすのは人の判断に残す）。DB の FK（P2003）は競合時の背止め。
 */
async function assertReferencesExist(
  db: PrismaClient,
  refs: { platformId?: number; creatorTypeId?: string }
) {
  const [platform, creatorType] = await Promise.all([
    refs.platformId === undefined
      ? null
      : db.platform.findUnique({ where: { id: refs.platformId }, select: { id: true } }),
    refs.creatorTypeId === undefined
      ? null
      : db.creatorType.findUnique({ where: { id: refs.creatorTypeId }, select: { id: true } })
  ]);
  if (refs.platformId !== undefined && !platform) {
    throw new HttpError(400, `未登録のプラットフォームです: ${refs.platformId}`, {
      platformId: refs.platformId
    });
  }
  if (refs.creatorTypeId !== undefined && !creatorType) {
    throw new HttpError(400, `未登録の役割です: ${refs.creatorTypeId}`, {
      creatorTypeId: refs.creatorTypeId
    });
  }
}

/**
 * 採録の役割対応表（CreatorRoleAlias）の CRUD と、取り込みダイアログの「選んだ対応を覚える」。
 * 管理画面 `/master/role-aliases` と取り込みダイアログが使う。認可はルータ内に貼らない
 * （creatorTypes.ts と同じ: 書き込みは writeGuard、API キーは apiScopeRules）。
 */
export function registerRoleAliasRoutes(router: Router, db: PrismaClient) {
  /**
   * **固定パスは `/role-aliases/:id` より先に登録する**（tags.ts の「固定パスは crud より先」の約束）。
   * Express 5 では `:id` に数値制約を書けないので、順序が逆だと `remember` が id として飲まれる。
   * 今は `:id` を持つのが PUT / DELETE だけで POST 同士は衝突しないが、順序を崩すと
   * 将来 `POST /role-aliases/:id/...` が生えた時に黙って壊れる。
   */
  router.post(
    '/role-aliases/remember',
    asyncHandler(async (req, res) => {
      const parsed = rememberSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new HttpError(400, '覚える対応の形式が正しくありません', {
          issues: parsed.error.issues
        });
      }
      // 未登録 id の 400（extra: { field, index, item }）と「1 行も書かない」はヘルパ側
      const results = await rememberRoleAliases(db, parsed.data.items);
      res.json({ results });
    })
  );

  router.get(
    '/role-aliases',
    asyncHandler(async (req, res) => {
      const platformId = parsePlatformIdQuery(req.query.platformId);
      const rows = await db.creatorRoleAlias.findMany({
        where: platformId === undefined ? undefined : { platformId },
        // 管理表の並び: サイトごとに固めて、その中は表記順
        orderBy: [{ platform: { name: 'asc' } }, { sourceRole: 'asc' }],
        select: ROLE_ALIAS_SELECT
      });
      res.json(rows.map(toRoleAliasDto));
    })
  );

  router.post(
    '/role-aliases',
    asyncHandler(async (req, res) => {
      const parsed = roleAliasCreateSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new HttpError(400, '対応の形式が正しくありません', { issues: parsed.error.issues });
      }
      await assertReferencesExist(db, parsed.data);
      try {
        const created = await db.creatorRoleAlias.create({
          data: parsed.data,
          select: ROLE_ALIAS_SELECT
        });
        res.status(201).json(toRoleAliasDto(created));
      } catch (e) {
        mapPrismaError(e, PRISMA_MESSAGES);
      }
    })
  );

  router.put(
    '/role-aliases/:id',
    asyncHandler(async (req, res) => {
      const id = parseAliasId(req.params.id as string);
      if (id === null) {
        throw new HttpError(404, '対応が見つかりません');
      }
      const parsed = roleAliasUpdateSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new HttpError(400, '対応の形式が正しくありません', { issues: parsed.error.issues });
      }
      const existing = await db.creatorRoleAlias.findUnique({
        where: { id },
        select: { id: true }
      });
      if (!existing) {
        throw new HttpError(404, '対応が見つかりません');
      }
      await assertReferencesExist(db, { creatorTypeId: parsed.data.creatorTypeId });
      try {
        const updated = await db.creatorRoleAlias.update({
          where: { id },
          data: parsed.data,
          select: ROLE_ALIAS_SELECT
        });
        res.json(toRoleAliasDto(updated));
      } catch (e) {
        mapPrismaError(e, PRISMA_MESSAGES);
      }
    })
  );

  router.delete(
    '/role-aliases/:id',
    asyncHandler(async (req, res) => {
      const id = parseAliasId(req.params.id as string);
      if (id === null) {
        throw new HttpError(404, '対応が見つかりません');
      }
      const existing = await db.creatorRoleAlias.findUnique({
        where: { id },
        select: { id: true }
      });
      if (!existing) {
        throw new HttpError(404, '対応が見つかりません');
      }
      await db.creatorRoleAlias.delete({ where: { id } });
      res.json({ success: true });
    })
  );
}
