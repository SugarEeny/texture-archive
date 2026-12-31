import { z } from 'zod';
import type { ContentDetailsInput } from '../contents/createContent';
import { HttpError } from '../HttpError';
import { collectedPayloadSchema } from '../inbox/collectedSchema';
import { lookupCreatorIdsByStableName } from '../lookupCreatorByName';
import { resolveCollectedPayload, type ResolvedPayload } from '../inbox/resolveCollected';
import { suggestPlan } from '../inbox/suggestPlan';
import type { Prisma, PrismaClient } from '../prismaClient';
import { newOwnerSchema } from './importDecisions';
import type {
  FolderImportNewOwner,
  FolderImportRoute,
  FolderImportSettings
} from './importDtoTypes';
import type { SiteOwner } from './siteOwner';

/** 持ち主が分からない作品に付けるマスタの名前 */
export const UNKNOWN_OWNER_NAME = '不明';

/**
 * 仮に入れた値（`FolderImportItem.provisional`）。後から採録が届いたとき、
 * **この値のままの項目だけ**を置き換える。人が決めた値はここに入れない。
 */
export const provisionalSchema = z.object({
  /** 仮の題名。人が付けたか、採録の題名なら null */
  title: z.string().nullable(),
  ownerUnknown: z.boolean()
});
export type ProvisionalValues = z.infer<typeof provisionalSchema>;

export interface NewContentValues {
  data: Prisma.ContentUncheckedCreateInput;
  details: ContentDetailsInput;
  provisional: ProvisionalValues | null;
  /** 採録にある持ち主のサイト上の ID。無い・マスタの相手が決まっているなら null */
  siteOwner: SiteOwner | null;
}

export type NewContentSettings = Pick<
  FolderImportSettings,
  'contentTypeId' | 'route' | 'platformId' | 'fallbackRatingId'
>;

interface OwnerRef {
  id: number | null;
  name: string;
}

function authorDetails(route: FolderImportRoute, author: OwnerRef): ContentDetailsInput {
  if (route === 'purchase') return { purchase: { author } };
  const ref = { authorId: author.id, authorName: author.name };
  return route === 'subscription'
    ? { subscription: { ...ref, planId: null } }
    : { socialMedia: ref };
}

function unknownDetails(route: FolderImportRoute): ContentDetailsInput {
  if (route === 'purchase') return { purchase: { publisher: { name: UNKNOWN_OWNER_NAME } } };
  const ref = { authorName: UNKNOWN_OWNER_NAME };
  return route === 'subscription' ? { subscription: ref } : { socialMedia: ref };
}

function siteOwnerOf(
  kind: SiteOwner['kind'],
  platformId: number,
  externalId: string | undefined,
  owner: OwnerRef
): SiteOwner | null {
  if (externalId === undefined || owner.id !== null) return null;
  return { kind, platformId, externalId, name: owner.name };
}

/** 採録の代表者。同じ名前の人が 2 人以上いるときは、別人に付けないよう止める */
export async function primaryAuthor(
  db: PrismaClient,
  resolved: ResolvedPayload
): Promise<OwnerRef | null> {
  const creator = resolved.primaryCreator;
  if (creator === null) return null;
  const isAmbiguous =
    creator.creatorId === null && (await lookupCreatorIdsByStableName(creator.name, db)).length > 1;
  if (isAmbiguous) {
    throw new HttpError(
      409,
      `同じ名前の作者が 2 人以上います: ${creator.name}（作品の取り込み画面で選んでください）`
    );
  }
  return { id: creator.creatorId, name: creator.creatorName ?? creator.name };
}

/**
 * 採録から、作品を作るときに要る値だけを決める（**引くだけで、マスタも作らない**）。
 * 発売日・タグ・価格などは、作った後に採録の一括反映と同じ処理で埋める。規則を 2 つ持たないため。
 */
export async function valuesFromCollected(
  db: PrismaClient,
  collectedId: number,
  settings: NewContentSettings
): Promise<NewContentValues> {
  const row = await db.collectedMetadata.findUnique({
    where: { id: collectedId },
    select: { platformId: true, externalId: true, url: true, payload: true }
  });
  if (!row) throw new HttpError(404, '採録が見つかりません（照合をやり直してください）');
  const parsed = collectedPayloadSchema.safeParse(JSON.parse(row.payload));
  if (!parsed.success) throw new HttpError(409, '採録の内容を読み取れません');
  const payload = parsed.data;
  if (!payload.title) throw new HttpError(409, '採録に題名がありません');

  const resolved = await resolveCollectedPayload(db, row.platformId, payload);
  const data = {
    title: payload.title.normalize('NFC'),
    contentTypeId: settings.contentTypeId,
    platformId: row.platformId,
    externalId: row.externalId,
    url: row.url,
    maturityRatingId: resolved.ageRating?.maturityRatingId ?? settings.fallbackRatingId
  };

  const { publisher } = resolved;
  if (settings.route === 'purchase' && publisher !== null) {
    const owner = { id: publisher.id, name: publisher.publisherName ?? publisher.name };
    return {
      data,
      details: { purchase: { publisher: owner } },
      provisional: null,
      siteOwner: siteOwnerOf('publisher', row.platformId, payload.publisherExternalId, owner)
    };
  }
  const author = await primaryAuthor(db, resolved);
  if (author === null) {
    const provisional = { title: null, ownerUnknown: true };
    return { data, details: unknownDetails(settings.route), provisional, siteOwner: null };
  }
  const details = authorDetails(settings.route, author);
  if (details.subscription) {
    const plan = await suggestPlan(db, row.platformId, payload, resolved);
    details.subscription.planId = plan?.planId ?? null;
  }
  const { primaryCreatorExternalId } = payload;
  const siteOwner = siteOwnerOf('creator', row.platformId, primaryCreatorExternalId, author);
  return { data, details, provisional: null, siteOwner };
}

function detailsOf(route: FolderImportRoute, owner: FolderImportNewOwner): ContentDetailsInput {
  if (owner.kind === 'unknown') return unknownDetails(route);
  const ref = { id: owner.id, name: owner.name };
  return owner.kind === 'publisher' ? { purchase: { publisher: ref } } : authorDetails(route, ref);
}

/** 採録の無いものを新規の作品にするときの値（「新規登録へ回す」で決めた題名と持ち主） */
export function valuesWithoutCollected(
  item: {
    /** 一覧に出している名前（題名も ID も読めないときの題名） */
    name: string;
    externalId: string | null;
    parsedTitle: string | null;
    newTitle: string | null;
    newOwner: string | null;
  },
  settings: NewContentSettings
): NewContentValues {
  const owner: FolderImportNewOwner =
    item.newOwner === null ? { kind: 'unknown' } : newOwnerSchema.parse(JSON.parse(item.newOwner));
  const title = item.newTitle ?? item.parsedTitle ?? item.externalId ?? item.name;
  const provisional = {
    title: item.newTitle === null ? title.normalize('NFC') : null,
    ownerUnknown: owner.kind === 'unknown'
  };
  return {
    data: {
      title: title.normalize('NFC'),
      contentTypeId: settings.contentTypeId,
      platformId: settings.platformId,
      externalId: settings.platformId === null ? null : item.externalId,
      maturityRatingId: settings.fallbackRatingId
    },
    details: detailsOf(settings.route, owner),
    provisional: provisional.title !== null || provisional.ownerUnknown ? provisional : null,
    siteOwner: null
  };
}
