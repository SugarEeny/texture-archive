import type { Prisma } from '../../prismaClient';
import type { CreatorProfileEnvelope } from '../creatorProfiles/creatorProfilesSchema';

type ReceivedAccount = NonNullable<CreatorProfileEnvelope['creator']['accounts']>[number];

const keyOf = (a: { platformName: string; externalId: string; basis: string }) =>
  [a.platformName, a.externalId, a.basis].join('\u0000');

/** プロフィールに溜めたアカウントを、届いたものに置き換える。変わったか（増減・根拠の違い）を返す */
export async function replaceProfileAccounts(
  tx: Prisma.TransactionClient,
  profileId: number,
  received: readonly ReceivedAccount[]
): Promise<boolean> {
  const next = received.map(({ platform, externalId, basis }) => ({
    platformName: platform,
    externalId,
    basis
  }));
  const prev = await tx.collectedCreatorAccount.findMany({ where: { profileId } });
  const prevKeys = new Set(prev.map(keyOf));
  if (prev.length === next.length && next.every((a) => prevKeys.has(keyOf(a)))) return false;
  await tx.collectedCreatorAccount.deleteMany({ where: { profileId } });
  await tx.collectedCreatorAccount.createMany({ data: next.map((a) => ({ ...a, profileId })) });
  return true;
}
