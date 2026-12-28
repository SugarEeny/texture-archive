import type { Prisma } from './prismaClient';

/**
 * 購入日（価格記録の取得日）の絞り込み。
 *
 * acquiredAt は 2 つの意味を持つ（server/helpers/priceRecordAcquiredAt.ts）:
 * - 時刻不明（acquiredTimeKnown=false）: 暦の日付を UTC 0 時に置いた値 → 日付どうしで両端を含めて比べる
 * - 時刻あり: 本当の瞬間 → 画面と同じ「端末のタイムゾーンでのその日」で比べる。境目は画面が
 *   `pdfromAt`（開始日の 0 時）/ `pdtoAt`（終了日の翌日 0 時）として添える。添えられていない・壊れている
 *   ときは UTC の日の境目へ倒す。to 側は「翌日 0 時より前」にしないと終了日の分が漏れる
 *
 * 時刻不明と時刻ありを同じ値で比べると、時刻ありの購入が終了日に漏れ、日付の境目もずれていた。
 */
export function buildPurchaseDateFilter(args: {
  from: string | null;
  to: string | null;
  fromAt?: string | null;
  toAt?: string | null;
}): Prisma.ContentWhereInput | undefined {
  const { from, to } = args;
  if (!from && !to) return undefined;

  const dayRange: { gte?: Date; lte?: Date } = {};
  if (from) dayRange.gte = new Date(from);
  if (to) dayRange.lte = new Date(to);

  const instantRange: { gte?: Date; lt?: Date } = {};
  if (from) instantRange.gte = validInstant(args.fromAt) ?? new Date(from);
  if (to) instantRange.lt = validInstant(args.toAt) ?? nextUtcDay(to);

  // 範囲は 1 つの some にまとめる（別々にすると別の行どうしで条件を満たしてしまう）
  return {
    priceRecords: {
      some: {
        OR: [
          { acquiredTimeKnown: false, acquiredAt: dayRange },
          { acquiredTimeKnown: true, acquiredAt: instantRange }
        ]
      }
    }
  };
}

function validInstant(v: string | null | undefined): Date | null {
  if (!v) return null;
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? null : d;
}

function nextUtcDay(day: string): Date {
  const d = new Date(day);
  d.setUTCDate(d.getUTCDate() + 1);
  return d;
}
