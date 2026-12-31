import { logger } from '../../logger';
import type { PrismaClient } from '../../prismaClient';
import { reflectPlansAfterImport, reflectProfilesAfterImport } from '../payments/importProposal';
import type { MappedAccount } from './judgeAccounts';
import { loadAccountJudgement } from './loadAccounts';

const LOG_MOD = 'inbox/linkAccounts';

/**
 * サイト違いの同じ人に、対応表の対応を広げる。新しく覚えた対応を返す。
 *
 * 書くのは**まだ対応の無いアカウントだけ**で、人が決めた対応は変えない。判定から書き込みまでの間に
 * 人が確定していれば、そちらが残る（`update: {}`）。失敗しても呼び出し側の処理は成功のままにする
 * （次にプロフィールが届くか、人が対応を確定したときにやり直される）。
 */
export async function linkAccounts(db: PrismaClient): Promise<MappedAccount[]> {
  try {
    const { toLink } = await loadAccountJudgement(db);
    if (toLink.length === 0) return [];
    await db.$transaction(
      toLink.map(({ platformId, externalId: payeeExternalId, creatorId }) =>
        db.collectedPayeeCreator.upsert({
          where: { platformId_payeeExternalId: { platformId, payeeExternalId } },
          create: { platformId, payeeExternalId, creatorId },
          update: {}
        })
      )
    );
    logger.info(LOG_MOD, 'Linked accounts of the same creators', { count: toLink.length });
    return toLink;
  } catch (err) {
    logger.warn(LOG_MOD, 'Failed to link accounts', { error: String(err) });
    return [];
  }
}

/** 対応を覚えた相手へ、受け皿で待っていたプランとプロフィールを反映する。throw しない */
export async function reflectLinkedAccounts(
  db: PrismaClient,
  dataDir: string,
  linked: readonly MappedAccount[]
): Promise<void> {
  for (const creatorId of new Set(linked.map((account) => account.creatorId))) {
    await reflectPlansAfterImport(db, dataDir, creatorId);
    await reflectProfilesAfterImport(db, dataDir, creatorId);
  }
}

/** 対応を 1 つ確定した後に呼ぶ。同じ人の別のサイトにも広げて、反映まで済ませる */
export async function linkAndReflectAccounts(db: PrismaClient, dataDir: string): Promise<void> {
  await reflectLinkedAccounts(db, dataDir, await linkAccounts(db));
}
