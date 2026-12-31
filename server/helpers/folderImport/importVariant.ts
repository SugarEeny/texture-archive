import { HttpError } from '../HttpError';
import type { Prisma, PrismaClient } from '../prismaClient';

export interface VariantParent {
  id: number;
  title: string;
  maturityRatingId: string | null;
}

/** バリアントを付ける先。本体を取り込めていなければ、バリアントだけの作品は作らずに止める */
export async function findVariantParent(db: PrismaClient, leadId: number): Promise<VariantParent> {
  const lead = await db.folderImportItem.findUniqueOrThrow({
    where: { id: leadId },
    select: {
      state: true,
      content: {
        select: {
          id: true,
          title: true,
          maturityRatingId: true,
          parentContentId: true,
          deletedAt: true
        }
      }
    }
  });
  if (lead.state !== 'done') {
    throw new HttpError(409, '本体を取り込めなかったため、このバリアントも取り込みませんでした');
  }
  const { content } = lead;
  if (content === null || content.deletedAt !== null || content.parentContentId !== null) {
    throw new HttpError(409, '本体の作品が見つかりません（消したか、別の作品のバリアントです）');
  }
  return content;
}

/**
 * バリアントの行を作り、件に書き込む（以後に落ちても、続きはこの作品で行う）。
 * レーティングは本体に合わせる。未設定で作ると、制限のある人への見え方が本体と食い違う。
 */
export async function createVariant(
  tx: Prisma.TransactionClient,
  parent: VariantParent,
  item: { id: number; variantLabel: string | null },
  contentTypeId: string
): Promise<number> {
  const child = await tx.content.create({
    data: {
      title: parent.title,
      parentContentId: parent.id,
      label: item.variantLabel,
      contentTypeId,
      maturityRatingId: parent.maturityRatingId
    }
  });
  await tx.folderImportItem.update({ where: { id: item.id }, data: { contentId: child.id } });
  return child.id;
}
