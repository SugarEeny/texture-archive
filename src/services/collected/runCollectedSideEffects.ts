// 採録由来の作品を保存した後の副作用（API を叩く層）。
//
// 保存（POST / PUT）が鍵を書き、ここは ①編集ページの補完だけ、取り込んだ購入を paid にする
// ②同じ鍵の冪等確認 + 取り込んだ購入への印（attach）③編集ページの補完だけ、定価を PriceRecord にする、
// の順に行う。**記事（説明文・記事本文）は作らない**: 保存前の下書きとして画面で編集でき、
// 記事の保存（アップロードの前）で一緒に作られる。
//
// **金額を書くのはアプリ（人の取り込み）だけ。** 投函も attach も作品の支出を作らないので、
// 追加ページはフォームの価格欄が、編集ページ（価格欄が無い）はここが唯一の書き手になる。
//
// **paid を attach より先に作る**のは、attach が「作品の paid がちょうど1件」を見て
// 印（priceRecordId）を張るため。順序が逆だと張る先がまだ無い。
// 純関数は src/utils/collected/ 側。

import { api } from '../api';
import { logger } from '../../utils/logger';
import type { AttachCollectedResult } from '../api/inboxApi';

const MOD = 'collected/sideEffects';

export const ATTACH_FAILED_MESSAGE =
  '作品は保存済みですが、鍵が採録と異なるため紐付けていません。採録一覧の「既存作品へ」から紐付け直せます';
export const PRICE_FAILED_MESSAGE = '紐付けは完了しましたが、定価を登録できませんでした';
export const PURCHASE_FAILED_MESSAGE =
  '作品は保存済みですが、購入価格を登録できなかったため紐付けていません。採録一覧の「既存作品へ」から紐付け直せます';

export type CollectedSideEffectStage = 'purchase' | 'attach' | 'price';

/** どの段で失敗したかを持つ。呼び出し側は message をそのまま ErrorBanner に出せる */
export class CollectedSideEffectError extends Error {
  constructor(
    readonly stage: CollectedSideEffectStage,
    message: string,
    readonly reason?: unknown
  ) {
    super(message);
    this.name = 'CollectedSideEffectError';
  }
}

export interface CollectedSideEffectsInput {
  contentId: number;
  /** attach は Platform の名前で受ける */
  collected: { platform: string; externalId: string };
  /** 人が採録の購入を取り込んだか。attach が作品の価格記録へ印を張る */
  recordPurchase: boolean;
  /**
   * 取り込んだ購入から作る paid。**編集ページだけ**（価格欄が無いので、ここが書き手になる）。
   * 追加ページはフォームの価格欄が既に作っているので渡さない（二重に作らないため）
   */
  purchasePrice?: { price: number; currency: string; purchasedAt: string };
  /** 既に priceType='paid' があれば作らない（定価と同じ扱い。再取り込みで支出を二重にしない） */
  hasPaidPrice: boolean;
  /** 編集ページの補完だけ。追加ページはフォームの価格欄へ入るので undefined のまま */
  listPrice?: { price: number; currency: string };
  /** 既に priceType='list' の PriceRecord があれば作らない（再取り込みで増やさない） */
  hasListPrice: boolean;
}

export interface CollectedSideEffectsResult {
  attach: AttachCollectedResult;
  purchaseRecorded: boolean;
  priceCreated: boolean;
}

export async function runCollectedSideEffects(
  input: CollectedSideEffectsInput
): Promise<CollectedSideEffectsResult> {
  const {
    contentId,
    collected,
    recordPurchase,
    purchasePrice,
    hasPaidPrice,
    listPrice,
    hasListPrice
  } = input;

  let purchaseRecorded = false;
  if (purchasePrice && !hasPaidPrice) {
    try {
      await api.createPriceRecord(contentId, {
        priceType: 'paid',
        price: purchasePrice.price,
        currency: purchasePrice.currency,
        acquiredAt: purchasePrice.purchasedAt
      });
      purchaseRecorded = true;
    } catch (err) {
      // ここで止める。作れないまま attach すると、印の張り先が無いまま鍵だけ入る
      logger.error(MOD, '購入価格の登録に失敗', err, { contentId });
      throw new CollectedSideEffectError('purchase', PURCHASE_FAILED_MESSAGE, err);
    }
  }

  let attach: AttachCollectedResult;
  try {
    attach = await api.attachCollected({
      platform: collected.platform,
      externalId: collected.externalId,
      contentId,
      recordPurchase
    });
  } catch (err) {
    // 人が鍵の欄を書き換えて保存した場合は 409。作品は残っているので、可視の失敗にして先へ進めない
    logger.error(MOD, '採録の紐付けに失敗', err, { contentId, ...collected });
    throw new CollectedSideEffectError('attach', ATTACH_FAILED_MESSAGE, err);
  }

  let priceCreated = false;
  if (listPrice && !hasListPrice) {
    try {
      await api.createPriceRecord(contentId, {
        priceType: 'list',
        price: listPrice.price,
        currency: listPrice.currency
      });
      priceCreated = true;
    } catch (err) {
      logger.error(MOD, '定価の登録に失敗', err, { contentId });
      throw new CollectedSideEffectError('price', PRICE_FAILED_MESSAGE, err);
    }
  }

  return { attach, purchaseRecorded, priceCreated };
}
