import type { Request } from 'express';
import { HttpError } from './HttpError';
import { amountDigitsMessage, fitsCurrencyDigits } from './inbox/currencyAmount';
import { currencyCodeField } from './inbox/schemaFields';
import { toAmount, type DecimalLike } from './stats/moneyAmount';
import { PLAN_DESCRIPTION_MAX_LENGTH } from './subscriptionPlanLimits';

/**
 * プランの月額（fee / currency）を見てよいか。
 * セッションは admin だけ（price-records と同じ）。API キーは money:read を持つときだけ
 * （キー認証では req.user も持ち主で埋まるため、role だけでは足りない）。
 */
export function canSeeMoney(req: Request): boolean {
  return req.user?.role === 'admin' && (!req.apiKey || req.apiKey.scopes.includes('money:read'));
}

/** 月額を取るクエリへ足す引数。全体 omit（prismaClient.ts）を、見てよい人にだけ外す */
export function planMoneyArgs(money: boolean): { omit?: { fee: false; currency: false } } {
  return money ? { omit: { fee: false, currency: false } } : {};
}

interface PlanRowLike {
  /** DB 由来の Decimal も受け、応答では number（主単位）へ戻す */
  fee?: number | DecimalLike | null;
  currency?: string | null;
}

/**
 * プランの応答を作る 1 か所。money が false なら fee / currency のキー自体を出さない。
 * 行にその列が無くても（全体 omit で外れていても）安全に動く
 */
export function toPlanDto<T extends PlanRowLike>(
  row: T,
  money: boolean
): Omit<T, 'fee' | 'currency'> & { fee?: number | null; currency?: string | null } {
  const { fee, currency, ...rest } = row;
  return money ? { ...rest, fee: toAmount(fee), currency: currency ?? null } : rest;
}

export interface PlanFeeInput {
  fee?: number | null;
  currency?: string | null;
}

/**
 * リクエスト本文の fee / currency を検証する。両方そろうか両方 null か両方省略のみ通す。
 * エラー文は編集ダイアログにそのまま出るので、欄の名前（月額・通貨）で言う
 * 返すオブジェクトは「指定されたキーだけ」を持つ（省略 = 変更しない、null = 消す）
 */
export function parsePlanFeeInput(body: Record<string, unknown>): PlanFeeInput {
  const hasFee = body.fee !== undefined;
  const hasCurrency = body.currency !== undefined;
  if (!hasFee && !hasCurrency) return {};
  if (!hasFee || !hasCurrency) {
    throw new HttpError(400, '月額と通貨は両方指定してください');
  }
  if (body.fee === null && body.currency === null) return { fee: null, currency: null };
  if (body.fee === null || body.currency === null) {
    throw new HttpError(400, '月額と通貨は両方指定するか、両方空にしてください');
  }
  const fee = body.fee;
  if (typeof fee !== 'number' || !Number.isFinite(fee) || fee < 0) {
    throw new HttpError(400, '月額は 0 以上の数値で指定してください');
  }
  const parsed = currencyCodeField('通貨').safeParse(body.currency);
  if (!parsed.success) {
    throw new HttpError(400, parsed.error.issues[0]?.message ?? '通貨が不正です');
  }
  if (!fitsCurrencyDigits(fee, parsed.data)) {
    throw new HttpError(400, amountDigitsMessage('月額', parsed.data));
  }
  return { fee, currency: parsed.data };
}

/**
 * リクエスト本文の description を検証する。省略 = 変更しない（undefined）、null = 消す。
 * 文字列は trim + NFC し、空は null。上限超過と文字列・null 以外は 400
 */
export function parsePlanDescriptionInput(
  body: Record<string, unknown>
): string | null | undefined {
  const raw = body.description;
  if (raw === undefined) return undefined;
  if (raw === null) return null;
  if (typeof raw !== 'string') throw new HttpError(400, 'description は文字列で指定してください');
  const value = raw.trim().normalize('NFC');
  if (value.length > PLAN_DESCRIPTION_MAX_LENGTH) {
    throw new HttpError(
      400,
      `description は${PLAN_DESCRIPTION_MAX_LENGTH}文字以内で指定してください`
    );
  }
  return value === '' ? null : value;
}
