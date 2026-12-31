import { linkAndReflectAccounts } from '../inbox/accounts/linkAccounts';
import {
  reflectPlansAfterImport,
  reflectProfilesAfterImport
} from '../inbox/payments/importProposal';
import { reflectProfilesForPublisher } from '../inbox/publisherProfiles/reflectPublisherProfiles';
import { logger } from '../logger';
import type { PrismaClient } from '../prismaClient';
import { valuesFromCollected, type NewContentSettings } from './newContentValues';
import type { RememberedOwner } from './siteOwner';

/** 作品を作ったときは作者のプランがまだ無かった。反映で増えていれば、同じ規則で選び直して付ける */
async function fillPlan(
  db: PrismaClient,
  contentId: number,
  collectedId: number,
  settings: NewContentSettings
): Promise<void> {
  const { details } = await valuesFromCollected(db, collectedId, settings);
  const planId = details.subscription?.planId ?? null;
  if (planId === null) return;
  await db.contentSubscription.updateMany({ where: { contentId, planId: null }, data: { planId } });
}

/**
 * 対応を覚えた持ち主へ、受け皿で待っていたプロフィール（作者はプランも）を反映する。
 * 画像のファイル操作があるので**作品を作るトランザクションの後**に呼ぶ。
 * 失敗しても取り込みは成功のまま（次の投函か、取り込みの画面での確定でやり直される）。
 */
export async function reflectNewOwner(
  db: PrismaClient,
  dataDir: string,
  owner: RememberedOwner,
  content: { id: number; collectedId: number },
  settings: NewContentSettings
): Promise<void> {
  if (owner.kind === 'publisher') {
    await reflectProfilesForPublisher(db, dataDir, owner.id);
    return;
  }
  await reflectPlansAfterImport(db, dataDir, owner.id);
  await reflectProfilesAfterImport(db, dataDir, owner.id);
  await linkAndReflectAccounts(db, dataDir);
  if (settings.route !== 'subscription') return;
  try {
    await fillPlan(db, content.id, content.collectedId, settings);
  } catch (err) {
    logger.warn('folderImport', 'Failed to set a plan (import succeeded)', {
      contentId: content.id,
      err
    });
  }
}
