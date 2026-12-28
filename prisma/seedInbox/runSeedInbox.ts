import fs from 'node:fs/promises';
import path from 'node:path';
import { attachContent } from '../../server/helpers/inbox/attachContent';
import { collectedEnvelopeSchema } from '../../server/helpers/inbox/collectedSchema';
import {
  saveCollectedThumbnail,
  validateCollectedThumbnail
} from '../../server/helpers/inbox/collectedThumbnail';
import { saveCreatorProfile } from '../../server/helpers/inbox/creatorProfiles/saveCreatorProfile';
import { creatorProfileEnvelopeSchema } from '../../server/helpers/inbox/creatorProfiles/creatorProfilesSchema';
import {
  declareFileSet,
  type FileSetDeclareResult
} from '../../server/helpers/inbox/files/declareFileSet';
import { declareFileSets } from '../../server/helpers/inbox/files/declareFileSets';
import {
  reflectPlansAfterImport,
  reflectProfilesAfterImport
} from '../../server/helpers/inbox/payments/importProposal';
import { paymentsEnvelopeSchema } from '../../server/helpers/inbox/payments/paymentsSchema';
import { savePayments } from '../../server/helpers/inbox/payments/savePayments';
import { plansEnvelopeSchema } from '../../server/helpers/inbox/plans/plansSchema';
import { savePlans } from '../../server/helpers/inbox/plans/savePlans';
import { reflectProfilesForPublisher } from '../../server/helpers/inbox/publisherProfiles/reflectPublisherProfiles';
import { savePublisherProfile } from '../../server/helpers/inbox/publisherProfiles/savePublisherProfile';
import { publisherProfileEnvelopeSchema } from '../../server/helpers/inbox/publisherProfiles/publisherProfilesSchema';
import { saveCollected } from '../../server/helpers/inbox/saveCollected';
import type { PrismaClient } from '../../server/helpers/prismaClient';
import { acceptBundleFiles } from './acceptBundles';
import { buildBundles, withBundleDeclarations, type SeedBundle } from './collectedBundles';
import { buildCollectedItems, type SeedCollectedItem } from './collectedEnvelopes';
import { buildCreatorEnvelopes } from './creatorEnvelopes';
import { withCollectedImages, withCreatorImages, withPublisherImages } from './inboxImages';
import { buildPublisherEnvelopes } from './publisherEnvelopes';
import { SEED_STORES } from './seedInboxNames';

/** seed と同名のパブリッシャーのうち、対応を覚えておくもの（残りは /inbox/publishers で人が選ぶ材料） */
export const REMEMBERED_PUBLISHERS = [
  { platform: SEED_STORES[0], externalId: 'pb-001', publisherName: '星空工房' },
  { platform: SEED_STORES[0], externalId: 'pb-002', publisherName: 'ゲームラボ東京' }
] as const;

export interface SeedInboxSummary {
  collected: number;
  fileSetsComplete: number;
  fileSetsPending: number;
  attached: number;
  payments: number;
  plans: number;
  creatorProfiles: number;
  publisherProfiles: number;
  provisionalPlatforms: number;
}

/** `dataDir/.inbox/` を丸ごと消す。中身は受け皿の DB の行の派生物だけ（`.inbox` 以外は触らない） */
export async function clearInboxFiles(dataDir: string): Promise<void> {
  await fs.rm(path.join(dataDir, '.inbox'), { recursive: true, force: true });
}

export interface SeedInboxOptions {
  /** 日時の基準日 */
  base: Date;
  /** 音声・動画の束に使う ffmpeg（null なら飛ばす） */
  ffmpeg: string | null;
}

const deps = { getFreeBytes: async () => null };

/** `server/routes/inbox/collected.ts` の POST と同じ手順で 1 件投函し、束を受け入れる */
async function postCollected(
  db: PrismaClient,
  dataDir: string,
  item: SeedCollectedItem,
  bundles: SeedBundle[]
): Promise<void> {
  const envelope = collectedEnvelopeSchema.parse(item.envelope);
  const thumbnail =
    envelope.thumbnail !== undefined ? validateCollectedThumbnail(envelope.thumbnail) : null;
  const result = await saveCollected(db, envelope);
  if (result.outcome !== item.expectOutcome) {
    throw new Error(
      `採録の結果が想定と違う: ${item.key} 期待=${item.expectOutcome} 実際=${result.outcome}`
    );
  }
  if (thumbnail !== null && result.outcome !== 'kept') {
    const thumbnailPath = await saveCollectedThumbnail(
      dataDir,
      result.platformId,
      result.externalId,
      thumbnail
    );
    await db.collectedMetadata.update({ where: { id: result.id }, data: { thumbnailPath } });
  }
  const files = envelope.files;
  if (files === undefined) return;
  const base = {
    collectedId: result.id,
    outcome: result.outcome,
    collectedAt: envelope.collectedAt
  };
  const declared: { kind: string; result: FileSetDeclareResult }[] = Array.isArray(files)
    ? (await declareFileSets(db, dataDir, { ...base, files }, deps)).map(({ kind, ...rest }) => ({
        kind,
        result: rest
      }))
    : [{ kind: files.kind, result: await declareFileSet(db, dataDir, { ...base, files }, deps) }];
  for (const { kind, result: r } of declared) {
    const bundle = bundles.find((b) => b.key === item.key && b.kind === kind);
    if (bundle) await acceptBundleFiles(db, dataDir, r, bundle);
  }
}

/** attach 候補を、同じプラットフォームでまだ鍵の無い作品（id 昇順）へ 1 件ずつ結ぶ */
async function attachCandidates(db: PrismaClient, items: SeedCollectedItem[]): Promise<number> {
  let attached = 0;
  for (const item of items.filter((i) => i.scenarios.includes('attachCandidate'))) {
    const platform = await db.platform.findUnique({ where: { name: item.envelope.platform } });
    const target = platform
      ? await db.content.findFirst({
          where: {
            platformId: platform.id,
            externalId: null,
            parentContentId: null,
            deletedAt: null
          },
          orderBy: { id: 'asc' }
        })
      : null;
    if (!platform || !target) throw new Error(`attach 先の作品が無い: ${item.key}`);
    await attachContent(db, {
      platformId: platform.id,
      externalId: item.envelope.externalId,
      contentId: target.id,
      recordPurchase: false
    });
    attached += 1;
  }
  return attached;
}

async function rememberPayees(
  db: PrismaClient,
  dataDir: string,
  payees: ReturnType<typeof buildCreatorEnvelopes>['payees']
): Promise<void> {
  for (const payee of payees) {
    if (!payee.mapToCreatorName) continue;
    const [platform, creator] = await Promise.all([
      db.platform.findUnique({ where: { name: payee.platform } }),
      db.creator.findFirst({ where: { name: payee.mapToCreatorName }, orderBy: { id: 'asc' } })
    ]);
    if (!platform || !creator) throw new Error(`対応付け先が無い: ${payee.name}`);
    await db.collectedPayeeCreator.upsert({
      where: {
        platformId_payeeExternalId: { platformId: platform.id, payeeExternalId: payee.externalId }
      },
      create: { platformId: platform.id, payeeExternalId: payee.externalId, creatorId: creator.id },
      update: { creatorId: creator.id }
    });
    await reflectPlansAfterImport(db, dataDir, creator.id);
    await reflectProfilesAfterImport(db, dataDir, creator.id);
  }
}

async function rememberPublishers(db: PrismaClient, dataDir: string): Promise<void> {
  for (const m of REMEMBERED_PUBLISHERS) {
    const [platform, publisher] = await Promise.all([
      db.platform.findUnique({ where: { name: m.platform } }),
      db.publisher.findFirst({ where: { name: m.publisherName }, orderBy: { id: 'asc' } })
    ]);
    if (!platform || !publisher)
      throw new Error(`パブリッシャーの対応先が無い: ${m.publisherName}`);
    await db.collectedSitePublisher.upsert({
      where: {
        platformId_publisherExternalId: {
          platformId: platform.id,
          publisherExternalId: m.externalId
        }
      },
      create: {
        platformId: platform.id,
        publisherExternalId: m.externalId,
        publisherId: publisher.id
      },
      update: { publisherId: publisher.id }
    });
    await reflectProfilesForPublisher(db, dataDir, publisher.id);
  }
}

async function summarize(db: PrismaClient, attached: number): Promise<SeedInboxSummary> {
  const [
    collected,
    fileSetsComplete,
    fileSetsPending,
    payments,
    plans,
    creatorProfiles,
    publisherProfiles,
    provisionalPlatforms
  ] = await Promise.all([
    db.collectedMetadata.count(),
    db.collectedFileSet.count({ where: { state: 'complete' } }),
    db.collectedFileSet.count({ where: { state: 'pending' } }),
    db.collectedPayment.count(),
    db.collectedPlan.count(),
    db.collectedCreatorProfile.count(),
    db.collectedPublisherProfile.count(),
    db.platform.count({ where: { provisional: true } })
  ]);
  return {
    collected,
    fileSetsComplete,
    fileSetsPending,
    attached,
    payments,
    plans,
    creatorProfiles,
    publisherProfiles,
    provisionalPlatforms
  };
}

/**
 * ブラウザ拡張の取り込みの受け皿に、試すためのデータを入れる。拡張の投函口と同じ `save*` を直接呼ぶ。
 * 前提: マスタ（Platform・Creator・Publisher・作品）が seed で作られていること、
 * 受け皿のテーブルが空であること（seed.ts の冒頭で消す）。
 * `dataDir/.inbox/` は DB の行の派生物だけなので丸ごと消してから始める（`.inbox` 以外は触らない）。
 */
export async function seedInbox(
  db: PrismaClient,
  dataDir: string,
  { base, ffmpeg }: SeedInboxOptions
): Promise<SeedInboxSummary> {
  await clearInboxFiles(dataDir);

  const rawItems = await withCollectedImages(buildCollectedItems(base));
  const bundles = await buildBundles(rawItems, ffmpeg);
  const items = withBundleDeclarations(rawItems, bundles);
  for (const item of items) await postCollected(db, dataDir, item, bundles);
  const attached = await attachCandidates(db, items);

  const creators = await withCreatorImages(buildCreatorEnvelopes(base));
  for (const e of creators.payments) await savePayments(db, paymentsEnvelopeSchema.parse(e));
  await rememberPayees(db, dataDir, creators.payees);
  for (const e of creators.plans) await savePlans(db, dataDir, plansEnvelopeSchema.parse(e));
  for (const e of creators.profiles) {
    await saveCreatorProfile(db, dataDir, creatorProfileEnvelopeSchema.parse(e));
  }

  for (const e of await withPublisherImages(buildPublisherEnvelopes())) {
    await savePublisherProfile(db, dataDir, publisherProfileEnvelopeSchema.parse(e));
  }
  await rememberPublishers(db, dataDir);

  return summarize(db, attached);
}
