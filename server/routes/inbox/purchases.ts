import type { Router } from 'express';
import { Prisma, type PrismaClient } from '../../helpers/prismaClient';
import { asyncHandler } from '../../helpers/asyncHandler';
import { parsePage, parsePageSize } from './paging';
import { parseCollectedId } from './collectedDto';
import { formatAcquiredAtOutput } from '../../helpers/priceRecordAcquiredAt';

/**
 * 買った事実の読み出し（支出の一覧）。**投函の口はここには無い** —— 購入は採録の封筒の
 * `purchase` として同じ行に入るので、書き込みは `POST /inbox/collected` ひとつだけ。
 *
 * **スコープは `money:read`**（`apiScopeRules.ts`）。返すのは実際に支払った額で、
 * `/stats/money` や `/contents/:id/price-records` と同じ「オーナーの個人情報」。
 * 採録の一覧・単品（`inbox:read`）は同じ行を読むが金額列を select しない —— 拡張のキーへ
 * 実支払額を漏らさないための境界がここにある（`collectedDto.ts` の COLLECTED_SELECT）。
 *
 * `?linked=false` は**まだ作品へ取り込んでいない購入**。溜まっていることに気付く唯一の口で、
 * 採録側の `?broken=true` と同じ役割を持つ。
 */
export function registerPurchaseRoutes(router: Router, db: PrismaClient) {
  router.get(
    '/inbox/purchases',
    asyncHandler(async (req, res) => {
      const where = buildPurchaseWhere(req.query);
      const page = parsePage(req.query.page);
      const pageSize = parsePageSize(req.query.pageSize);

      const [total, rows] = await Promise.all([
        db.collectedMetadata.count({ where }),
        db.collectedMetadata.findMany({
          where,
          select: PURCHASE_SELECT,
          // 「買った順」で並べる。同時刻でも並びが揺れないよう id で決着
          orderBy: [{ purchasedAt: 'desc' }, { id: 'desc' }],
          skip: (page - 1) * pageSize,
          take: pageSize
        })
      ]);

      res.json({ items: rows.map(toPurchaseDto), total, page, pageSize });
    })
  );
}

/** 支出の一覧で返す形。金額の列を含むのはこの口だけ */
const PURCHASE_SELECT = {
  id: true,
  platformId: true,
  platform: { select: { name: true } },
  externalId: true,
  purchasedAt: true,
  purchasedTimeKnown: true,
  price: true,
  currency: true,
  moduleVersion: true,
  priceRecordId: true,
  receivedAt: true
} as const;

type PurchaseRow = Prisma.CollectedMetadataGetPayload<{ select: typeof PURCHASE_SELECT }>;

/**
 * 採録行を支出の形へ。**購入のある行しか渡さない**（where で price を絞る）ので、
 * 金額と購入日は非 null として扱う。
 *
 * - `price` は Prisma の Decimal。そのまま JSON にすると `{ s, e, d }` のような内部表現で
 *   出るので数値へ落とす（金額の桁数では精度は失われない）
 * - `priceRecordId` そのものは返さず `linked` に畳む。価格記録の id は内部の鍵で、
 *   画面も拡張も引く手段を持たない。**有無だけが意味を持つ**（＝人が作品へ取り込んだか）
 */
function toPurchaseDto(row: PurchaseRow) {
  return {
    id: row.id,
    platformId: row.platformId,
    platform: row.platform.name,
    externalId: row.externalId,
    // 時刻不明は YYYY-MM-DD（投函と同じ形）
    purchasedAt: row.purchasedAt
      ? formatAcquiredAtOutput(row.purchasedAt, row.purchasedTimeKnown)
      : null,
    price: row.price === null ? null : Number(row.price),
    currency: row.currency,
    moduleVersion: row.moduleVersion,
    linked: row.priceRecordId !== null,
    receivedAt: row.receivedAt.toISOString()
  };
}

/**
 * 絞り込み。**購入のある行だけ**を母集団にする（採録だけの行は支出ではない）。
 *
 * `platform` は未登録の名前でも 400 にしない（空配列を返す）。絞り込みは検索であって
 * 投函ではない（collected.ts の buildCollectedWhere と同じ判断）。`platformId` が数値で
 * なければ同じく空結果へ倒す。
 */
function buildPurchaseWhere(query: Record<string, unknown>): Prisma.CollectedMetadataWhereInput {
  const where: Prisma.CollectedMetadataWhereInput = { price: { not: null } };
  const platform = query.platform;
  if (typeof platform === 'string' && platform !== '') {
    // 保存側が NFC で持つので検索側も揃える（entityResolver.ts と同じ理由）
    where.platform = { name: platform.normalize('NFC') };
  }
  if (query.linked === 'false') where.priceRecordId = null;
  if (query.linked === 'true') where.priceRecordId = { not: null };

  const rawPlatformId = query.platformId;
  if (typeof rawPlatformId === 'string' && rawPlatformId !== '') {
    const platformId = parseCollectedId(rawPlatformId);
    // 空集合の in は「どの行にも一致しない」。-1 のような番兵を置くより意図が読める
    if (platformId === null) where.id = { in: [] };
    else where.platformId = platformId;
  }
  const externalId = query.externalId;
  if (typeof externalId === 'string' && externalId !== '') {
    where.externalId = externalId.normalize('NFC');
  }
  return where;
}
