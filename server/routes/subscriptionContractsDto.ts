import { z } from 'zod';
import { HttpError } from '../helpers/HttpError';
import { isValidCurrencyCode, resolveBaseAmount } from '../helpers/priceRecordUtils';
import { isValidPeriod, periodsOverlap } from '../helpers/subscriptionContracts/contractPeriod';
import { toAmount, type DecimalLike } from '../helpers/stats/aggregateMoney';

/**
 * サブスク契約 API の入力スキーマ・DTO 変換・期間重複の純粋述語。
 * ルート本体（subscriptionContracts.ts）を行数の目安に収めるため切り出している。
 *
 * **日付はカレンダー日（`YYYY-MM-DD`）で読み書きする**。DB へは UTC 00:00 固定の
 * DateTime として書き、返すときも `YYYY-MM-DD` へ戻す（読み書きで対称）。
 * 時刻を持たせると統計の日境界（既定 JST 04:00）で課金日が前日へ落ち、課金月が
 * まるごと 1 ヶ月ずれる（`2026-03-01T00:00+09:00` → `2026-02-28`）。フロント側も
 * `<input type="date">` の値を素通しするため、ISO instant を返すとローカル時刻換算が
 * 挟まって UTC 以西のユーザーで 1 日ずれる。
 */

export const CONTRACT_CYCLES = ['monthly', 'yearly', 'once'] as const;
export type ContractCycle = (typeof CONTRACT_CYCLES)[number];

/** 'inbox' は採録の決済履歴から取り込んだ契約（§16）。手入力の画面は source を選ばせず、編集時は元の値を素通しする */
const CONTRACT_SOURCES = ['manual', 'email', 'inbox'] as const;

/** 形が合っていても暦上存在しない日（2026-02-30）は Date が NaN になる。素通しすると保存時に 500 */
function isRealDay(day: string): boolean {
  const d = new Date(`${day}T00:00:00.000Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === day;
}

const daySchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine(isRealDay);

const contractSchema = z
  .object({
    planId: z.number().int().positive().nullish(),
    platformId: z.number().int().positive().nullish(),
    amount: z.number().min(0),
    currency: z.string().refine(isValidCurrencyCode).default('JPY'),
    baseAmount: z.number().min(0).nullish(),
    cycle: z.enum(CONTRACT_CYCLES),
    startedAt: daySchema,
    endedAt: daySchema.nullish(),
    note: z.string().max(1000).nullish(),
    source: z.enum(CONTRACT_SOURCES).default('manual'),
    externalRef: z.string().min(1).max(255).nullish()
  })
  .strict()
  .superRefine((v, ctx) => {
    // 両方入ると「どの支払いか」が決まらず、統計側で二重計上か取りこぼしになる
    const targets = [v.planId, v.platformId].filter((x) => x != null).length;
    if (targets !== 1) {
      ctx.addIssue({
        code: 'custom',
        message: '契約対象はプランかプラットフォームのどちらか一方を指定してください'
      });
    }
    if (v.endedAt == null) return;
    // once は「点」の支払い。アクセス期間は PriceRecord.expiresAt の仕事
    if (v.cycle === 'once') {
      ctx.addIssue({ code: 'custom', message: '単発（once）の契約に終了日は指定できません' });
    } else if (!isValidPeriod(v.startedAt, v.endedAt)) {
      // 閉区間 [startedAt, endedAt]。開始日と同じ日は 1 日の契約として有効
      ctx.addIssue({ code: 'custom', message: '終了日は開始日以降にしてください' });
    }
  });

/** zod の既定メッセージは英語なので、フィールド名から日本語の文言を作る */
const FIELD_LABELS: Record<string, string> = {
  planId: 'プラン',
  platformId: 'プラットフォーム',
  amount: '金額',
  currency: '通貨コード',
  baseAmount: '換算額',
  cycle: '課金周期',
  startedAt: '開始日',
  endedAt: '終了日',
  note: 'メモ',
  source: '取り込み元',
  externalRef: '外部参照キー'
};

/** 検証済みの入力（省略された任意項目は null へ潰してある） */
export interface ContractInput {
  planId: number | null;
  platformId: number | null;
  amount: number;
  currency: string;
  baseAmount: number | null;
  cycle: ContractCycle;
  /** `YYYY-MM-DD` */
  startedAt: string;
  /** `YYYY-MM-DD`。null は継続中 */
  endedAt: string | null;
  note: string | null;
  source: string;
  externalRef: string | null;
}

export function parseContractBody(body: unknown): ContractInput {
  const parsed = contractSchema.safeParse(body);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    const label = FIELD_LABELS[String(issue?.path[0] ?? '')];
    const message =
      issue?.code === 'custom' ? issue.message : `${label ?? '契約'}の入力値が不正です`;
    throw new HttpError(400, message);
  }
  const v = parsed.data;
  return {
    planId: v.planId ?? null,
    platformId: v.platformId ?? null,
    amount: v.amount,
    currency: v.currency,
    baseAmount: v.baseAmount ?? null,
    cycle: v.cycle,
    startedAt: v.startedAt,
    endedAt: v.endedAt ?? null,
    note: v.note ?? null,
    source: v.source,
    externalRef: v.externalRef ?? null
  };
}

/** カレンダー日 → UTC 00:00 固定の DateTime */
export function dayToUtcDate(day: string): Date {
  return new Date(`${day}T00:00:00.000Z`);
}

/** UTC 00:00 固定の DateTime → カレンダー日。`getDate()` 等のローカル時刻換算は使わない */
export function utcDateToDay(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export interface ContractData extends Omit<ContractInput, 'startedAt' | 'endedAt'> {
  baseCurrency: string;
  startedAt: Date;
  endedAt: Date | null;
}

/** 検証済み入力を Prisma へ渡す形へ。換算額の規則は priceRecordUtils に集約している */
export function buildContractData(input: ContractInput): ContractData {
  return {
    ...input,
    baseAmount: resolveBaseAmount(input.amount, input.currency, input.baseAmount),
    baseCurrency: 'JPY',
    startedAt: dayToUtcDate(input.startedAt),
    endedAt: input.endedAt === null ? null : dayToUtcDate(input.endedAt)
  };
}

// ============================================
// 期間の重複（閉区間 [startedAt, endedAt]）
// ============================================

/** 重複判定に必要な最小の形。`id` は更新時に自分自身を除外するためのもの（新規は省略） */
export interface ContractPeriod {
  id?: number;
  planId: number | null;
  platformId: number | null;
  cycle: string;
  /** `YYYY-MM-DD`（辞書順 = 時系列順なので文字列のまま比較できる） */
  startedAt: string;
  /** `YYYY-MM-DD`。null は継続中 = 無限大 */
  endedAt: string | null;
}

function isSameTarget(a: ContractPeriod, b: ContractPeriod): boolean {
  if (a.planId !== null && a.planId === b.planId) return true;
  return a.platformId !== null && a.platformId === b.platformId;
}

/**
 * 同一対象で期間が重なる既存契約を返す（無ければ null）。
 *
 * - 閉区間 `[startedAt, endedAt]`。終了日は最後に有効な日なので、
 *   前の契約の終了日 == 次の契約の開始日（同じ日に終わって始まる）は**重複**、翌日からなら重複しない
 * - `cycle='once'` は点の支払いなので**候補側・既存側のどちらでも対象外**
 * - `candidate.id` を持つ（= 更新）ときは自分自身を除外する
 */
export function findOverlap(
  existing: readonly ContractPeriod[],
  candidate: ContractPeriod
): ContractPeriod | null {
  if (candidate.cycle === 'once') return null;
  for (const other of existing) {
    if (other.cycle === 'once') continue;
    if (candidate.id !== undefined && other.id === candidate.id) continue;
    if (!isSameTarget(other, candidate)) continue;
    if (periodsOverlap(other, candidate)) return other;
  }
  return null;
}

/** {@link findOverlap} の述語版 */
export function overlaps(existing: readonly ContractPeriod[], candidate: ContractPeriod): boolean {
  return findOverlap(existing, candidate) !== null;
}

// ============================================
// 読み取り DTO
// ============================================

/** 重複判定に使う DB 行の最小形 */
export interface ContractPeriodRow {
  id: number;
  planId: number | null;
  platformId: number | null;
  cycle: string;
  startedAt: Date;
  endedAt: Date | null;
}

export function toContractPeriod(row: ContractPeriodRow): ContractPeriod {
  return {
    id: row.id,
    planId: row.planId,
    platformId: row.platformId,
    cycle: row.cycle,
    startedAt: utcDateToDay(row.startedAt),
    endedAt: row.endedAt === null ? null : utcDateToDay(row.endedAt)
  };
}

type AmountLike = number | string | DecimalLike;

/** `CONTRACT_INCLUDE` 付きで取った行の構造的な型（Prisma の生成型に依存しない） */
export interface ContractRow extends ContractPeriodRow {
  amount: AmountLike;
  currency: string;
  baseAmount: AmountLike | null;
  baseCurrency: string;
  note: string | null;
  source: string;
  externalRef: string | null;
  plan: {
    id: number;
    name: string;
    archivedAt: Date | null;
    author: { name: string; distinguishingText: string | null };
  } | null;
  platform: { id: number; name: string; type: string } | null;
  _count: { collectedPayments: number };
}

export interface SubscriptionContractDto {
  id: number;
  /** 契約対象。planId / platformId の排他をクライアント側で解かずに済ませるための派生値 */
  targetKind: 'plan' | 'platform';
  targetId: number;
  /** 一覧の表示名。プランは作者名を前置しないとどの作家のプランか分からない */
  targetName: string;
  planId: number | null;
  platformId: number | null;
  /** 廃止済みプランの契約か（過去契約の編集は許すが、選び直しは促したい） */
  planArchived: boolean;
  amount: number;
  currency: string;
  baseAmount: number | null;
  baseCurrency: string;
  cycle: string;
  /** `YYYY-MM-DD` */
  startedAt: string;
  /** `YYYY-MM-DD`。null は継続中 */
  endedAt: string | null;
  note: string | null;
  source: string;
  externalRef: string | null;
  /** この契約に結ばれた決済（採録の決済履歴）の件数。削除すると未取り込みへ戻る */
  paymentCount: number;
}

/**
 * 同名別人の作者のプランを見分けるための作者表示名（「山田太郎（声優）」）。
 * フロントの選択肢と書式を揃える（`src/utils/creatorDisplayLabel.ts`。サーバは src を読み込めないので同じ規則をここにも置く）
 */
function authorLabel(author: { name: string; distinguishingText: string | null }): string {
  const dt = author.distinguishingText?.trim();
  return dt ? `${author.name}（${dt}）` : author.name;
}

export function toContractDto(row: ContractRow): SubscriptionContractDto {
  const isPlan = row.planId !== null;
  return {
    id: row.id,
    targetKind: isPlan ? 'plan' : 'platform',
    targetId: (isPlan ? row.planId : row.platformId) ?? 0,
    targetName: isPlan
      ? row.plan
        ? `${authorLabel(row.plan.author)} / ${row.plan.name}`
        : '(不明なプラン)'
      : (row.platform?.name ?? '(不明なプラットフォーム)'),
    planId: row.planId,
    platformId: row.platformId,
    planArchived: row.plan?.archivedAt != null,
    // Decimal は集計層より奥へ入れない（`0 + decimal` が文字列連結に化ける）
    amount: toAmount(row.amount) ?? 0,
    currency: row.currency,
    baseAmount: toAmount(row.baseAmount),
    baseCurrency: row.baseCurrency,
    cycle: row.cycle,
    startedAt: utcDateToDay(row.startedAt),
    endedAt: row.endedAt === null ? null : utcDateToDay(row.endedAt),
    note: row.note,
    source: row.source,
    externalRef: row.externalRef,
    paymentCount: row._count.collectedPayments
  };
}
