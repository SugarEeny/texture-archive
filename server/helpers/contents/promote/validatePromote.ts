/**
 * 本体とバリアントの入れ替え（promote）の事前検証。
 * 通ったら、入れ替えの計算と適用に要る材料（旧本体・新本体・兄弟・家族の id）を返す。
 *
 * 拒否: 対象無し 404 / 対象が本体 400 / 対象か旧本体がゴミ箱 409 /
 *       家族のどれかが処理中 409 / 旧本体か対象が実体を貸し借りしている 409。
 * 論理削除の兄弟は拒否せず、親の付け替えに含める（復元されたとき新しい本体の下に戻るため）。
 * 視聴制限による 404 は呼び出し側（ルートの単品ガード）が先に行う。
 */
import { HttpError } from '../../HttpError';
import { isContentProcessing } from '../../isContentProcessing';
import type { PrismaClient } from '../../prismaClient';
import type { PromoteSide } from './promotePlan';

export interface PromoteTargets {
  oldMain: PromoteSide;
  newMain: PromoteSide;
  /** 旧本体と新本体を除く、本体の子（論理削除を含む） */
  siblingIds: number[];
  /** 旧本体 + 新本体 + 兄弟 */
  familyIds: number[];
}

const SIDE_SELECT = {
  id: true,
  label: true,
  title: true,
  platformId: true,
  externalId: true,
  url: true,
  releaseDate: true,
  releasedAt: true,
  maturityRatingId: true,
  score: true,
  volNumber: true,
  seriesId: true,
  createdAt: true,
  accessedAt: true,
  diffGroupVersion: true,
  diffGroupedAt: true,
  diffGroupsEditedAt: true,
  parentContentId: true,
  fileSourceContentId: true,
  deletedAt: true
} as const;

const LEND_MESSAGE = '実体の貸し借りがある作品は入れ替えられません';

export async function validatePromote(
  db: PrismaClient,
  dataDir: string,
  targetId: number
): Promise<PromoteTargets> {
  const target = await db.content.findUnique({ where: { id: targetId }, select: SIDE_SELECT });
  if (!target) throw new HttpError(404, '作品が見つかりません');
  if (target.parentContentId === null) throw new HttpError(400, '既に本体です');

  const [oldMain, children] = await Promise.all([
    db.content.findUnique({ where: { id: target.parentContentId }, select: SIDE_SELECT }),
    db.content.findMany({
      where: { parentContentId: target.parentContentId },
      select: { id: true }
    })
  ]);
  if (!oldMain) throw new HttpError(404, '本体が見つかりません');
  if (target.deletedAt || oldMain.deletedAt) {
    throw new HttpError(409, 'ゴミ箱にある作品は入れ替えられません');
  }

  const siblingIds = children.map((c) => c.id).filter((id) => id !== targetId);
  const familyIds = [oldMain.id, targetId, ...siblingIds];

  const processing = await Promise.all(familyIds.map((id) => isContentProcessing(dataDir, id)));
  if (processing.some(Boolean)) {
    throw new HttpError(409, '処理中の作品があるため入れ替えられません');
  }

  // 実体を借りている / 貸しているのは、旧本体と対象だけを見る（兄弟は入れ替えで動かない）
  if (oldMain.fileSourceContentId !== null || target.fileSourceContentId !== null) {
    throw new HttpError(409, LEND_MESSAGE);
  }
  const lent = await db.content.findFirst({
    where: { fileSourceContentId: { in: [oldMain.id, targetId] } },
    select: { id: true }
  });
  if (lent) throw new HttpError(409, LEND_MESSAGE);

  return { oldMain, newMain: target, siblingIds, familyIds };
}
