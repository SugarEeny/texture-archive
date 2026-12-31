import { attachContentDetails, type ContentDetailsInput } from '../contents/createContent';
import { lookupCreatorIds, lookupPublisherId } from '../entityResolver';
import type { Prisma } from '../prismaClient';

/** 採録に書かれた持ち主の、サイト上の ID。マスタの人・サークルとの対応を覚える鍵 */
export interface SiteOwner {
  kind: 'creator' | 'publisher';
  platformId: number;
  externalId: string;
  name: string;
}

/** 対応を覚えた相手（マスタの行） */
export interface RememberedOwner {
  kind: SiteOwner['kind'];
  id: number;
}

async function findOwnerId(
  tx: Prisma.TransactionClient,
  { kind, name }: SiteOwner
): Promise<number | null> {
  if (kind === 'publisher') return lookupPublisherId(name, tx);
  return (await lookupCreatorIds(name, tx))[0] ?? null;
}

async function rememberOwner(
  tx: Prisma.TransactionClient,
  { kind, platformId, externalId }: SiteOwner,
  id: number
): Promise<void> {
  if (kind === 'publisher') {
    await tx.collectedSitePublisher.upsert({
      where: { platformId_publisherExternalId: { platformId, publisherExternalId: externalId } },
      create: { platformId, publisherExternalId: externalId, publisherId: id },
      update: {}
    });
    return;
  }
  await tx.collectedPayeeCreator.upsert({
    where: { platformId_payeeExternalId: { platformId, payeeExternalId: externalId } },
    create: { platformId, payeeExternalId: externalId, creatorId: id },
    update: {}
  });
}

/**
 * 作品に持ち主を付け、**持ち主をここで新しく作ったときだけ**、サイトの ID との対応を覚える。
 *
 * 同じ名前の人・サークルが既にいれば、同名の別人かもしれないので覚えない（人が確定する）。
 * いるかどうかは作る直前に、同じトランザクションの中で見る。値を決めてから作品を作るまでに
 * ファイルのコピーで何分も空き、その間に人が登録していることがあるため。
 */
export async function attachDetailsAndRememberOwner(
  tx: Prisma.TransactionClient,
  contentId: number,
  details: ContentDetailsInput,
  siteOwner: SiteOwner | null
): Promise<RememberedOwner | null> {
  const isNew = siteOwner !== null && (await findOwnerId(tx, siteOwner)) === null;
  await attachContentDetails(tx, contentId, details);
  if (!isNew) return null;
  const id = await findOwnerId(tx, siteOwner);
  if (id === null) return null;
  await rememberOwner(tx, siteOwner, id);
  return { kind: siteOwner.kind, id };
}
