import type { Router } from 'express';
import { Prisma, type PrismaClient } from '../../helpers/prismaClient';
import { asyncHandler } from '../../helpers/asyncHandler';
import { HttpError } from '../../helpers/HttpError';
import { logger } from '../../helpers/logger';
import { collectedPayloadSchema, type CollectedPayload } from '../../helpers/inbox/collectedSchema';
import { resolveCollectedPayload } from '../../helpers/inbox/resolveCollected';
import { pickPlanForRequiredFee } from '../../helpers/inbox/pickPlanForRequiredFee';
import type { CollectedPlanSuggestion } from '../../helpers/inbox/collectedDtoTypes';
import { findLinkedContents, linkedContentOf } from '../../helpers/inbox/linkedContents';
import {
  COLLECTED_SELECT,
  parseCollectedId,
  toCollectedDto,
  type CollectedRow
} from './collectedDto';
import { formatAcquiredAtOutput } from '../../helpers/priceRecordAcquiredAt';
import { toAmount } from '../../helpers/stats/moneyAmount';

const LOG_MOD = 'inbox/resolved';

/**
 * 採録の解決結果 `GET /inbox/collected/:id/resolved?contentId=`。
 *
 * 採録の payload を今のマスタへ突き合わせた**候補**を返す（`resolveCollectedPayload`）。
 * 取り込みダイアログが既定値として見せるためのもので、**何も書かない**。
 *
 * `?contentId=` は編集ページ（既存作品の補完）だけが渡す。指定時だけ、作品側の材料から
 * - `hasDescription`: 作品に紹介文（Content.description）が既にあるか（あれば説明文の
 *   取り込みを既定 OFF にし、再取り込みで上書きしない）
 * - `hasListPrice`: `priceType='list'` の PriceRecord が既にあるか（あれば定価の取り込みを
 *   既定 OFF にし、補完のたびに定価が増えない）
 * - `hasPaidPrice`: `priceType='paid'` が既にあるか。編集ページには価格欄が無く、購入を
 *   取り込むと保存後の副作用が paid を作るので、既にあるなら既定 OFF にして支出を二重にしない
 * を返す。未指定なら null。
 *
 * `planSuggestion` は採録の `requiredFee`（閲覧に必要な支援額）を満たす、主たる作者の一番安い
 * プラン（`pickPlanForRequiredFee`）。プランの月額は金額なので、money:read のこの口だけが返す。`?contentId=` 指定時（編集ページの補完）は
 * 扱わないので null。
 *
 * **この口だけ `money:read`。** 採録の一覧・単品（`inbox:read`）と違って `purchase` に
 * 実支払額を載せる —— 取り込みダイアログと購入価格欄が「記録される金額」をそのまま見せる
 * ために要る。拡張はこの口を使わない（使うのは画面だけ）ので、収集プリセットの権限は
 * 増やさずに済む（`apiScopeRules.ts` で一覧のルールより先に個別ルールを置いている）。
 */
export function registerCollectedResolvedRoute(router: Router, db: PrismaClient) {
  router.get(
    '/inbox/collected/:id/resolved',
    asyncHandler(async (req, res) => {
      const id = parseCollectedId(req.params.id);
      const row =
        id === null
          ? null
          : await db.collectedMetadata.findUnique({
              where: { id },
              select: { ...COLLECTED_SELECT, ...PURCHASE_SELECT }
            });
      if (!row) throw new HttpError(404, '採録が見つかりません');
      const contentId = parseContentIdQuery(req.query.contentId);
      const payload = parseStoredPayload(row);

      // 互いに独立なので並列に引く
      const [resolved, linked, facts] = await Promise.all([
        resolveCollectedPayload(db, row.platformId, payload),
        findLinkedContents(db, [row]),
        contentId === null ? null : loadContentFacts(db, contentId, row.id)
      ]);

      // 編集ページの補完（contentId 指定）はプランを扱わない
      const planSuggestion =
        contentId === null ? await suggestPlan(db, row.platformId, payload, resolved) : null;
      const collected = toCollectedDto(row, linkedContentOf(linked, row));
      res.json({
        collected,
        articleBody: payload.articleBody ?? null,
        resolved,
        linkedContent: collected.linkedContent,
        purchase: toPurchase(row),
        planSuggestion,
        hasDescription: facts === null ? null : facts.hasDescription,
        hasListPrice: facts === null ? null : facts.listCount > 0,
        hasPaidPrice: facts === null ? null : facts.paidCount > 0,
        hasCollectedArticle: facts === null ? null : facts.collectedArticleCount > 0
      });
    })
  );
}

/**
 * 金額を含む列。**この口でだけ足す**（採録の一覧・単品は COLLECTED_SELECT のまま）。
 * `linked` は「人が作品へ取り込んだか」で、取り込み済みならダイアログは既定 OFF にする
 */
const PURCHASE_SELECT = {
  purchasedAt: true,
  purchasedTimeKnown: true,
  price: true,
  currency: true,
  priceRecordId: true
} as const;

type PurchaseRow = {
  purchasedAt: Date | null;
  purchasedTimeKnown: boolean;
  price: Prisma.Decimal | null;
  currency: string | null;
  priceRecordId: string | null;
};

/** 買った事実。買っていない商品は null（行ごと出さない） */
function toPurchase(row: PurchaseRow) {
  if (row.purchasedAt === null || row.price === null || row.currency === null) return null;
  return {
    // 時刻不明は YYYY-MM-DD（入力と同じ形）。ISO で返すと画面が無い時刻を出す
    purchasedAt: formatAcquiredAtOutput(row.purchasedAt, row.purchasedTimeKnown),
    // Decimal をそのまま JSON にすると内部表現で出る（金額の桁数では精度は失われない）
    price: Number(row.price),
    currency: row.currency,
    /** 既に人が作品へ取り込んでいるか。true なら再取り込みで支出を増やさないよう既定 OFF */
    linked: row.priceRecordId !== null
  };
}

/** 必要額を満たすプランの候補。必要額が無い・作者が未解決・該当なしなら null */
async function suggestPlan(
  db: PrismaClient,
  platformId: number,
  payload: CollectedPayload,
  resolved: { primaryCreator: { creatorId: number | null } | null }
): Promise<CollectedPlanSuggestion | null> {
  const { requiredFee } = payload;
  const creatorId = resolved.primaryCreator?.creatorId ?? null;
  if (!requiredFee || creatorId === null) return null;
  const plans = await db.subscriptionPlan.findMany({
    where: { authorId: creatorId, archivedAt: null },
    // 月額は既定の取得結果から外れている（prismaClient の全体 omit）ので明示的に取る
    select: {
      id: true,
      name: true,
      tier: true,
      fee: true,
      currency: true,
      archivedAt: true,
      collectedPlan: { select: { platformId: true, supporting: true } }
    }
  });
  const picked = pickPlanForRequiredFee(
    requiredFee,
    plans.map((p) => ({ ...p, fee: toAmount(p.fee) })),
    platformId
  );
  if (!picked) return null;
  return {
    creatorId,
    planId: picked.id,
    name: picked.name,
    fee: picked.fee,
    currency: picked.currency,
    requiredFee
  };
}

/** `?contentId=`。未指定は null。正の整数以外は 400（存在しない作品の 404 とは区別する） */
function parseContentIdQuery(raw: unknown): number | null {
  if (raw === undefined) return null;
  if (typeof raw === 'string' && /^[1-9]\d*$/.test(raw)) return Number(raw);
  throw new HttpError(400, 'contentId は正の整数で指定してください');
}

/**
 * 保存済みの payload を型付けする。保存時に同じスキーマを通っているので通常は成功する。
 * 失敗するのは**スキーマを後から締めて旧行が合わなくなった**ときで、黙って空で返すより
 * 500 + ログで可視化する（締める側は旧行の移行を伴う、という契約をここで固定する）。
 */
function parseStoredPayload(row: CollectedRow): CollectedPayload {
  const parsed = collectedPayloadSchema.safeParse(JSON.parse(row.payload));
  if (!parsed.success) {
    logger.error(LOG_MOD, 'Stored collected payload does not match the schema', parsed.error, {
      id: row.id
    });
    throw new HttpError(500, '採録の内容を読み取れません');
  }
  return parsed.data;
}

/** contentId 指定時だけ引く作品側の材料。作品が無ければ 404 */
async function loadContentFacts(
  db: PrismaClient,
  contentId: number,
  collectedId: number
): Promise<{
  hasDescription: boolean;
  listCount: number;
  paidCount: number;
  collectedArticleCount: number;
}> {
  const [content, listCount, paidCount, collectedArticleCount] = await Promise.all([
    // 紹介文は作品の列（全体 omit なので select で明示する）
    db.content.findUnique({ where: { id: contentId }, select: { id: true, description: true } }),
    db.priceRecord.count({ where: { contentId, priceType: 'list' } }),
    db.priceRecord.count({ where: { contentId, priceType: 'paid' } }),
    // この採録から作った記事（二重に作らないための判定）。記事は作品で、本体にも子にもなる
    db.content.count({
      where: {
        articleCollectedId: collectedId,
        OR: [{ id: contentId }, { parentContentId: contentId }]
      }
    })
  ]);
  if (!content) throw new HttpError(404, '作品が見つかりません');
  return {
    hasDescription: content.description !== null,
    listCount,
    paidCount,
    collectedArticleCount
  };
}
