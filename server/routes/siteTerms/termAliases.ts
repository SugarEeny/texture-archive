import type { Router } from 'express';
import type { PrismaClient } from '../../helpers/prismaClient';
import { asyncHandler } from '../../helpers/asyncHandler';
import { HttpError } from '../../helpers/HttpError';
import { mapPrismaError } from '../../helpers/prismaErrorHandler';
import { rememberSiteTerms } from '../../helpers/siteTerms/rememberSiteTerms';
import {
  TARGET_MASTER,
  isSiteTermKind,
  type SiteTermKind
} from '../../helpers/siteTerms/siteTermKind';
import {
  SITE_TERM_SELECT,
  rememberSchema,
  termAliasCreateSchema,
  termAliasUpdateSchema,
  toTermAliasDto
} from './schemas';

const PRISMA_MESSAGES = {
  duplicate: '同じプラットフォーム・種目に同じ表記の対応が既にあります',
  // 事前確認（assertPlatformExists）で 400 に写しているので、ここへ来るのは競合した時だけ
  fkConflict: '未登録のプラットフォームです'
};

/** 数値以外の :id は存在しない行と同じ扱い（404）。role-aliases の parseAliasId と同じ */
function parseAliasId(raw: string): number | null {
  return /^\d+$/.test(raw) ? Number(raw) : null;
}

/** `?platformId=` は任意。あれば正の整数のみ（それ以外は 400。無指定と黙って同一視しない） */
function parsePlatformIdQuery(raw: unknown): number | undefined {
  if (raw === undefined) return undefined;
  if (typeof raw === 'string' && /^[1-9]\d*$/.test(raw)) return Number(raw);
  throw new HttpError(400, 'platformId は正の整数で指定してください');
}

/** `?kind=` は任意。あれば SiteTermKind のみ（それ以外は 400） */
function parseKindQuery(raw: unknown): SiteTermKind | undefined {
  if (raw === undefined) return undefined;
  if (typeof raw === 'string' && isSiteTermKind(raw)) return raw;
  throw new HttpError(400, 'kind は workFormat か ageRating で指定してください');
}

/**
 * 未登録の platform は**作らず** 400 で突き返す（`resolvePlatformId` / role-aliases と同じ姿勢）。
 * DB の FK（P2003）は競合時の背止め。
 */
async function assertPlatformExists(db: PrismaClient, platformId: number) {
  const platform = await db.platform.findUnique({
    where: { id: platformId },
    select: { id: true }
  });
  if (!platform) {
    throw new HttpError(400, `未登録のプラットフォームです: ${platformId}`, { platformId });
  }
}

/**
 * kind に対して未登録の targetId は**作らず** 400（`TARGET_MASTER[kind].label` 入りの文言）。
 * kind によって寄せ先マスタ（ContentType / MaturityRating）が変わるため、この 1 段を通す。
 */
async function assertTargetExists(db: PrismaClient, kind: SiteTermKind, targetId: string) {
  const exists = await TARGET_MASTER[kind].exists(db, targetId);
  if (!exists) {
    throw new HttpError(400, `未登録の${TARGET_MASTER[kind].label}です: ${targetId}`, {
      targetId
    });
  }
}

/**
 * 行の集合から kind ごとに targetId を集め、寄せ先マスタの表示名をまとめて引く。
 * kind は高々 2 種類なので、混在していても最大 2 クエリで済む（item ごとに findUnique する
 * ループ内クエリを作らない）。マスタから消えた targetId は Map に載らない
 * （呼び出し側で `target: null` になる。行は残す）。
 *
 * 戻り値の鍵は `${kind}\0${targetId}`（NUL 区切りは rememberSiteTerms の keyOf と同じ）。
 */
async function resolveTargetNames(
  db: PrismaClient,
  rows: readonly { kind: string; targetId: string }[]
): Promise<Map<string, string>> {
  const idsByKind = new Map<SiteTermKind, Set<string>>();
  for (const row of rows) {
    if (!isSiteTermKind(row.kind)) continue;
    const ids = idsByKind.get(row.kind) ?? new Set<string>();
    ids.add(row.targetId);
    idsByKind.set(row.kind, ids);
  }

  const names = new Map<string, string>();
  await Promise.all(
    [...idsByKind.entries()].map(async ([kind, ids]) => {
      const found = await TARGET_MASTER[kind].findNames(db, [...ids]);
      for (const [id, name] of found) names.set(`${kind}\0${id}`, name);
    })
  );
  return names;
}

/**
 * 採録の用語対応表（SiteTermAlias）の CRUD と、取り込みダイアログの「選んだ対応を覚える」。
 * 管理画面 `/master/role-aliases`（用語タブ）と取り込みダイアログが使う。認可はルータ内に
 * 貼らない（role-aliases.ts と同じ: 書き込みは writeGuard、API キーは apiScopeRules）。
 */
export function registerTermAliasRoutes(router: Router, db: PrismaClient) {
  /**
   * **固定パスは `/term-aliases/:id` より先に登録する**（tags.ts / role-aliases.ts の
   * 「固定パスは crud より先」の約束）。順序が逆だと `remember` が id として飲まれる。
   */
  router.post(
    '/term-aliases/remember',
    asyncHandler(async (req, res) => {
      const parsed = rememberSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new HttpError(400, '覚える対応の形式が正しくありません', {
          issues: parsed.error.issues
        });
      }
      // 未登録 id の 400（extra: { field, index, item }）と「1 行も書かない」はヘルパ側
      const results = await rememberSiteTerms(db, parsed.data.items);
      res.json({ results });
    })
  );

  router.get(
    '/term-aliases',
    asyncHandler(async (req, res) => {
      const platformId = parsePlatformIdQuery(req.query.platformId);
      const kind = parseKindQuery(req.query.kind);
      const rows = await db.siteTermAlias.findMany({
        where: {
          ...(platformId === undefined ? {} : { platformId }),
          ...(kind === undefined ? {} : { kind })
        },
        // 管理表の並び: サイトごとに固めて、その中は種目順・表記順
        orderBy: [{ platform: { name: 'asc' } }, { kind: 'asc' }, { sourceTerm: 'asc' }],
        select: SITE_TERM_SELECT
      });
      const names = await resolveTargetNames(db, rows);
      res.json(
        rows.map((row) => toTermAliasDto(row, names.get(`${row.kind}\0${row.targetId}`) ?? null))
      );
    })
  );

  router.post(
    '/term-aliases',
    asyncHandler(async (req, res) => {
      const parsed = termAliasCreateSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new HttpError(400, '対応の形式が正しくありません', { issues: parsed.error.issues });
      }
      await assertPlatformExists(db, parsed.data.platformId);
      await assertTargetExists(db, parsed.data.kind, parsed.data.targetId);
      try {
        const created = await db.siteTermAlias.create({
          data: parsed.data,
          select: SITE_TERM_SELECT
        });
        const names = await resolveTargetNames(db, [created]);
        res
          .status(201)
          .json(toTermAliasDto(created, names.get(`${created.kind}\0${created.targetId}`) ?? null));
      } catch (e) {
        mapPrismaError(e, PRISMA_MESSAGES);
      }
    })
  );

  router.put(
    '/term-aliases/:id',
    asyncHandler(async (req, res) => {
      const id = parseAliasId(req.params.id as string);
      if (id === null) {
        throw new HttpError(404, '対応が見つかりません');
      }
      const parsed = termAliasUpdateSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new HttpError(400, '対応の形式が正しくありません', { issues: parsed.error.issues });
      }
      const existing = await db.siteTermAlias.findUnique({
        where: { id },
        select: { id: true, kind: true }
      });
      if (!existing) {
        throw new HttpError(404, '対応が見つかりません');
      }
      // 更新後の kind は既存行の kind（ボディでは変更できない）
      if (parsed.data.targetId !== undefined && isSiteTermKind(existing.kind)) {
        await assertTargetExists(db, existing.kind, parsed.data.targetId);
      }
      try {
        const updated = await db.siteTermAlias.update({
          where: { id },
          data: parsed.data,
          select: SITE_TERM_SELECT
        });
        const names = await resolveTargetNames(db, [updated]);
        res.json(
          toTermAliasDto(updated, names.get(`${updated.kind}\0${updated.targetId}`) ?? null)
        );
      } catch (e) {
        mapPrismaError(e, PRISMA_MESSAGES);
      }
    })
  );

  router.delete(
    '/term-aliases/:id',
    asyncHandler(async (req, res) => {
      const id = parseAliasId(req.params.id as string);
      if (id === null) {
        throw new HttpError(404, '対応が見つかりません');
      }
      const existing = await db.siteTermAlias.findUnique({ where: { id }, select: { id: true } });
      if (!existing) {
        throw new HttpError(404, '対応が見つかりません');
      }
      await db.siteTermAlias.delete({ where: { id } });
      res.json({ success: true });
    })
  );
}
