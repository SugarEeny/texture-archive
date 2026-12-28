import type { PrismaClient } from '../../prismaClient';
import { findPublisherCandidates } from './findPublisherCandidates';
import {
  mergePublisherInbox,
  sitePublisherKey,
  type MergePublisherProfileRow,
  type PublisherTargetRow
} from './mergePublisherInbox';
import type { PublisherInboxItem } from './publisherInboxDtoTypes';

const targetSelect = { id: true, name: true, iconPath: true, nameReading: true } as const;

/**
 * `GET /inbox/publishers` の中身。受け皿の全行（platform 名つき）と対応表（対応先の Publisher つき）を
 * 独立に読み出し（`Promise.all`）、対応を覚えていない行の名前だけ候補を引いて `mergePublisherInbox` に渡す。
 */
export async function loadPublisherInbox(db: PrismaClient): Promise<PublisherInboxItem[]> {
  const [profileRows, siteRows] = await Promise.all([
    db.collectedPublisherProfile.findMany({
      select: {
        id: true,
        platformId: true,
        platform: { select: { name: true } },
        publisherExternalId: true,
        name: true,
        nameReading: true,
        iconPath: true,
        reflectedPublisherId: true,
        reflectedIconHash: true,
        reflectedNameReading: true,
        lastSeenAt: true
      }
    }),
    db.collectedSitePublisher.findMany({
      select: {
        platformId: true,
        publisherExternalId: true,
        publisher: { select: targetSelect }
      }
    })
  ]);
  const profiles: MergePublisherProfileRow[] = profileRows.map(({ platform, ...r }) => ({
    ...r,
    platform: platform.name
  }));
  const remembered = new Map<string, PublisherTargetRow>(
    siteRows.map((r) => [sitePublisherKey(r.platformId, r.publisherExternalId), r.publisher])
  );
  // 確定済みの行は候補を出さないので、未確定の行の名前だけ引く
  const names = [
    ...new Set(
      profiles
        .filter((p) => !remembered.has(sitePublisherKey(p.platformId, p.publisherExternalId)))
        .map((p) => p.name)
    )
  ];
  const candidates = await findPublisherCandidates(db, names);
  return mergePublisherInbox({ profiles, remembered, candidates });
}
