import { Router } from 'express';
import { z } from 'zod';
import type { PrismaClient } from '../helpers/prismaClient';
import {
  isValidPriceType,
  isValidCurrencyCode,
  buildPriceRecordData
} from '../helpers/priceRecordUtils';
import { asyncHandler } from '../helpers/asyncHandler';
import { HttpError } from '../helpers/HttpError';
import { createRequireAdmin } from '../helpers/auth';
import { invalidateStatsCache } from '../helpers/stats/statsCache';
import { parseAcquiredAtInput } from '../helpers/priceRecordAcquiredAt';

/**
 * 金額の訂正で受けるボディ。**`.strict()`** にして `priceType` を弾く —— paid ↔ list を
 * 付け替えられると支出の集計が静かに狂う（種別を変えたいなら作り直すべき操作）。
 * 省略したキーは触らない（部分更新）。
 */
const priceRecordPatchSchema = z
  .object({
    price: z.number().min(0).nullable().optional(),
    currency: z
      .string()
      .refine(isValidCurrencyCode, {
        message: '有効な通貨コード（ISO 4217 大文字3文字）が必要です'
      })
      .optional(),
    /** 非 JPY の換算額。省略時は currency / price から resolveBaseAmount が決め直す */
    baseAmount: z.number().nullable().optional(),
    note: z.string().nullable().optional(),
    /** `YYYY-MM-DD`（時刻不明）かオフセット付きの ISO。読み方は helpers/priceRecordAcquiredAt.ts */
    acquiredAt: z.string().optional()
  })
  .strict();

/** 取得日の入力を読む。日付だけなら時刻不明の暦の日付、オフセット付きならその瞬間 */
function parseAcquired(v: unknown): { acquiredAt: Date; acquiredTimeKnown: boolean } {
  const parsed = typeof v === 'string' ? parseAcquiredAtInput(v) : null;
  if (!parsed) {
    throw new HttpError(
      400,
      'acquiredAt は YYYY-MM-DD かオフセット付きの ISO 8601 で指定してください'
    );
  }
  return parsed;
}

export function createPriceRecordsRouter(db: PrismaClient) {
  const router = Router();

  // 購入額はオーナーの個人情報。GET も含め admin 限定にする
  // （writeGuard は GET を素通しするため、ここで塞がないと生レコードが漏れる）。
  // パス限定にするのが要点で、router.use(mw) だと本ルータを素通りする
  // 他の /api リクエストまで 403 になる
  router.use('/contents/:id/price-records', createRequireAdmin());

  router.get(
    '/contents/:id/price-records',
    asyncHandler(async (req, res) => {
      const contentId = Number(req.params.id);
      const records = await db.priceRecord.findMany({
        where: { contentId },
        orderBy: { acquiredAt: 'desc' }
      });
      res.json(records);
    })
  );

  router.post(
    '/contents/:id/price-records',
    asyncHandler(async (req, res) => {
      const contentId = Number(req.params.id);
      const {
        priceType,
        price,
        currency = 'JPY',
        // 非 JPY は price から換算額を導けないため、ここで受け取らないと
        // baseAmount が常に null になり金額統計から丸ごと脱落する
        baseAmount,
        note,
        acquiredAt,
        expiresAt,
        subscriptionPlanId
      } = req.body;

      if (!priceType || !isValidPriceType(priceType)) {
        throw new HttpError(400, '有効な priceType（"paid" または "list"）が必要です');
      }
      if (!isValidCurrencyCode(currency)) {
        throw new HttpError(400, '有効な通貨コード（ISO 4217 大文字3文字）が必要です');
      }

      const acquired = acquiredAt !== undefined ? parseAcquired(acquiredAt) : undefined;

      const content = await db.content.findUnique({ where: { id: contentId } });
      if (!content) {
        throw new HttpError(404, '作品が見つかりません');
      }

      const data = buildPriceRecordData({
        contentId,
        priceType,
        price: price ?? null,
        currency,
        baseAmount: baseAmount ?? null,
        note,
        ...(acquired ?? {}),
        expiresAt: expiresAt ? new Date(expiresAt) : null,
        subscriptionPlanId: subscriptionPlanId ?? null
      });
      const record = await db.priceRecord.create({ data });
      invalidateStatsCache('money');
      res.status(201).json(record);
    })
  );

  /**
   * 金額の訂正。行の id は変えない —— 採録の取り込み印（`CollectedMetadata.priceRecordId`）が
   * 生きたまま残る（作り直すと SetNull で落ち、張り直しを忘れると「未取り込み」に戻る）。
   *
   * 採録の一括反映の「上書きモード」がここを使う。
   *
   * **削除は下の DELETE で受ける。** 以前はここに「削除の口は作らない —— 統計から支出を
   * 消す操作は別の危険」と書いていたが、誤登録・二重計上を直す手段が無く作品ごと消すしか
   * なかった（`docs/done/status_log_until_2026-12.md` の既知の問題）ため今回追加する。削除すると
   * `CollectedMetadata.priceRecordId` が SetNull で外れ、採録が「未取り込み」に戻る —— これは
   * 事故ではなく仕様（取り込み直せる）。
   */
  router.patch(
    '/contents/:id/price-records/:recordId',
    asyncHandler(async (req, res) => {
      const contentId = Number(req.params.id);
      const recordId = String(req.params.recordId);

      const parsed = priceRecordPatchSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new HttpError(400, '価格記録の形式が正しくありません', {
          issues: parsed.error.issues
        });
      }

      // **contentId で必ず絞る。** id だけで引くと、URL の作品を無視して他の作品の
      // 記録を書き換えられる（金額はオーナーの個人情報で、経路ごとに絞りを忘れない）
      const existing = await db.priceRecord.findFirst({
        where: { id: recordId, contentId },
        select: { id: true, price: true, currency: true, baseAmount: true }
      });
      if (!existing) throw new HttpError(404, '価格記録が見つかりません');

      const patch = parsed.data;
      const price = patch.price !== undefined ? patch.price : Number(existing.price);
      const currency = patch.currency ?? existing.currency;
      const data = buildPriceRecordData({
        contentId,
        // 種別は変えない（スキーマで弾いているが、書き込み側でも固定しておく）
        priceType: 'paid',
        price,
        currency,
        // **毎回 resolveBaseAmount に決め直させる。** 金額や通貨が変わったのに
        // 換算額が古い値のまま残ると、統計だけが以前の支出を持ち続ける
        baseAmount: patch.baseAmount ?? null,
        ...(patch.note !== undefined ? { note: patch.note } : {}),
        ...(patch.acquiredAt !== undefined ? parseAcquired(patch.acquiredAt) : {})
      });
      // priceType / contentId は既存の値のままにする（data から外す）
      const { priceType: _priceType, contentId: _contentId, ...updatable } = data;
      const record = await db.priceRecord.update({ where: { id: recordId }, data: updatable });
      invalidateStatsCache('money');
      res.json(record);
    })
  );

  /**
   * 削除。**`findFirst` → `delete` の2段にしない** —— 削除は既存行の値を使わないので、
   * `deleteMany` + `count === 0` の1段で 404 まで判定する（`subscriptionContracts.ts` と同じ作法）。
   * `where` に `contentId` を必ず入れる（id だけで引くと他作品の記録を消せる。PATCH と同じ理由）。
   */
  router.delete(
    '/contents/:id/price-records/:recordId',
    asyncHandler(async (req, res) => {
      const contentId = Number(req.params.id);
      const recordId = String(req.params.recordId);

      const { count } = await db.priceRecord.deleteMany({ where: { id: recordId, contentId } });
      if (count === 0) throw new HttpError(404, '価格記録が見つかりません');

      invalidateStatsCache('money');
      res.json({ success: true });
    })
  );

  return router;
}
