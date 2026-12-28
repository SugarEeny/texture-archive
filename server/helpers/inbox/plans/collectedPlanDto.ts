import type { PrismaClient } from '../../prismaClient';
import type { CollectedPlanDto } from '../payments/paymentDtoTypes';
import { toAmount, type DecimalLike } from '../../stats/moneyAmount';

/**
 * 拡張から届いたサイトのプラン（`CollectedPlan`）を API の形へ（決済の画面とプランの画面が共有する）。
 * 画像の配信口は `routes/inbox/planImage.ts`。URL はここだけが組み立てる（口は :id を受けるだけ）。
 */

/** 画像が変わったら URL も変わるようにする版（`imageHash` の先頭）。ブラウザのキャッシュを確実に切る */
const VERSION_LENGTH = 12;

export function buildCollectedPlanImageUrl(id: number, imageHash: string): string {
  return `/api/inbox/plans/${id}/image?v=${imageHash.slice(0, VERSION_LENGTH)}`;
}

const SELECT = {
  id: true,
  name: true,
  fee: true,
  currency: true,
  description: true,
  adult: true,
  supporting: true,
  goneAt: true,
  planId: true,
  position: true,
  imagePath: true,
  imageHash: true
} as const;

/** 消えていない行（position 順）→ 消えた行（position 順） */
export function compareCollectedPlans(
  a: { goneAt: Date | null; position: number; id: number },
  b: { goneAt: Date | null; position: number; id: number }
): number {
  return (
    Number(a.goneAt !== null) - Number(b.goneAt !== null) || a.position - b.position || a.id - b.id
  );
}

/** 行を API の形へ（`position` は並べるためだけに読むので返さない） */
export function toCollectedPlanDto(row: {
  id: number;
  name: string;
  fee: number | DecimalLike;
  currency: string;
  description: string | null;
  adult: boolean | null;
  supporting: boolean;
  goneAt: Date | null;
  planId: number | null;
  imagePath: string | null;
  imageHash: string | null;
}): CollectedPlanDto {
  return {
    id: row.id,
    name: row.name,
    fee: toAmount(row.fee) ?? 0,
    currency: row.currency,
    description: row.description,
    adult: row.adult,
    supporting: row.supporting,
    gone: row.goneAt !== null,
    planId: row.planId,
    imageUrl:
      row.imagePath !== null && row.imageHash !== null
        ? buildCollectedPlanImageUrl(row.id, row.imageHash)
        : null
  };
}

/** その支払先に届いたサイトのプラン。消えていない行（position 順）→ 消えた行（position 順） */
export async function loadCollectedPlans(
  db: PrismaClient,
  platformId: number,
  payeeExternalId: string
): Promise<CollectedPlanDto[]> {
  const rows = await db.collectedPlan.findMany({
    where: { platformId, creatorExternalId: payeeExternalId },
    select: SELECT
  });
  return rows.sort(compareCollectedPlans).map(toCollectedPlanDto);
}
