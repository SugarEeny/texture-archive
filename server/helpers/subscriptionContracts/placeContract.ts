import type { Prisma } from '../prismaClient';
import { HttpError } from '../HttpError';
import {
  findOverlap,
  toContractPeriod,
  type ContractInput
} from '../../routes/subscriptionContractsDto';

/** 重複判定に要るのは期間だけ。金額まで引かない */
const PERIOD_SELECT = {
  id: true,
  planId: true,
  platformId: true,
  cycle: true,
  startedAt: true,
  endedAt: true
} as const;

/**
 * 契約対象の実在確認と期間重複の検査。サブスク契約を置くルート（手入力の CRUD・採録の決済の取り込み）が
 * 同じ判定で契約を作るためのもの。
 *
 * 失敗は `HttpError` で投げる（呼び出し側のルートは `errorHandler` で応答にするか、自分で写す）:
 * - 400: 指定されたプラン / プラットフォームが無い
 * - 409: 同じ対象で期間が重複する契約がある（`extra.conflictId` に重複した契約の id）
 *
 * FK 違反（P2003）に任せると「使用中」と区別できない 409 になるため、先に 400 で返す。
 * 重複は check-then-insert なので呼び出し側で `$transaction` に囲む
 * （better-sqlite3 は同期実行で実質シリアライズされるが、意図をコードに残す）。
 */
export async function assertContractIsPlaceable(
  tx: Prisma.TransactionClient,
  input: ContractInput,
  selfId?: number
): Promise<void> {
  if (input.planId !== null) {
    const plan = await tx.subscriptionPlan.findUnique({
      where: { id: input.planId },
      select: { id: true }
    });
    if (!plan) throw new HttpError(400, '指定されたプランが見つかりません');
  } else if (input.platformId !== null) {
    const platform = await tx.platform.findUnique({
      where: { id: input.platformId },
      select: { id: true }
    });
    if (!platform) throw new HttpError(400, '指定されたプラットフォームが見つかりません');
  }

  // 上の実在確認とは**意図的に直列**。対象が存在しないなら siblings を引く意味が無く、
  // better-sqlite3 は同期実行なので `Promise.all` で並列にしても得が無い
  // （サーバ規約の「相互に依存しないクエリは Promise.all」は、この短絡が優先する例）
  const siblings = await tx.subscriptionContract.findMany({
    where: input.planId !== null ? { planId: input.planId } : { platformId: input.platformId },
    select: PERIOD_SELECT
  });
  const conflict = findOverlap(siblings.map(toContractPeriod), {
    id: selfId,
    planId: input.planId,
    platformId: input.platformId,
    cycle: input.cycle,
    startedAt: input.startedAt,
    endedAt: input.endedAt
  });
  if (conflict) {
    throw new HttpError(
      409,
      `同じ対象で期間が重複する契約があります（${conflict.startedAt} 〜 ${conflict.endedAt ?? '継続中'}）`,
      { conflictId: conflict.id }
    );
  }
}
