import {
  primaryAuthor,
  provisionalSchema,
  UNKNOWN_OWNER_NAME,
  type ProvisionalValues
} from '../folderImport/newContentValues';
import { HttpError } from '../HttpError';
import type { PrismaClient } from '../prismaClient';
import type { ContentRow } from './applyPlanTypes';
import type { CollectedResolved } from './collectedDtoTypes';

/** 「不明」から置き換える持ち主 */
export interface OwnerReplacement {
  side: 'publisher' | 'author';
  id: number | null;
  name: string;
  /** 作品の種類。書き込む欄が違う */
  route: 'purchase' | 'subscription' | 'socialMedia';
  /** 「不明」の作者の id。クレジットの行も外す。サークルなら null */
  unknownAuthorId: number | null;
}

/** 仮の値のまま残っていて、採録で置き換えてよいもの */
export interface ProvisionalState {
  /** 今も入っている仮の題名。置き換えないなら null */
  title: string | null;
  owner: OwnerReplacement | null;
  notes: string[];
}

export const NO_PROVISIONAL: ProvisionalState = { title: null, owner: null, notes: [] };

/** フォルダからの取り込みで仮に入れた値を、作品ごとに引く */
export async function loadProvisionalValues(
  db: PrismaClient,
  contentIds: number[]
): Promise<Map<number, ProvisionalValues>> {
  const rows = await db.folderImportItem.findMany({
    where: { contentId: { in: contentIds }, provisional: { not: null } },
    select: { contentId: true, provisional: true }
  });
  return new Map(
    rows.map((row) => [row.contentId!, provisionalSchema.parse(JSON.parse(row.provisional!))])
  );
}

/** いまの持ち主が「不明」なら、その欄。人が直していれば null */
function unknownOwnerOf({
  contentPurchase,
  contentSubscription,
  contentSocialMedia
}: ContentRow): Pick<OwnerReplacement, 'route' | 'unknownAuthorId'> | null {
  if (contentPurchase?.publisher?.name === UNKNOWN_OWNER_NAME) {
    return { route: 'purchase', unknownAuthorId: null };
  }
  if (contentSubscription?.author.name === UNKNOWN_OWNER_NAME) {
    return { route: 'subscription', unknownAuthorId: contentSubscription.author.id };
  }
  if (contentSocialMedia?.author.name === UNKNOWN_OWNER_NAME) {
    return { route: 'socialMedia', unknownAuthorId: contentSocialMedia.author.id };
  }
  return null;
}

/**
 * 仮の値のうち、**今もそのまま残っているもの**だけを置き換えの対象にする。何も書かない。
 * 持ち主の決め方は、採録から新しく作品を作るときと同じ（購入はサークルを先に、無ければ代表の作者）。
 */
export async function resolveProvisional(
  db: PrismaClient,
  content: ContentRow,
  stored: ProvisionalValues | undefined,
  { collected, resolved }: CollectedResolved
): Promise<ProvisionalState> {
  if (stored === undefined) return NO_PROVISIONAL;
  // 採録の題名が仮の題名と同じなら、置き換えるものが無い
  const isSameTitle = collected.payload.title?.normalize('NFC') === content.title;
  const title = stored.title === content.title && !isSameTitle ? stored.title : null;

  const unknown = stored.ownerUnknown ? unknownOwnerOf(content) : null;
  if (unknown === null) return { title, owner: null, notes: [] };
  const { publisher } = resolved;
  if (unknown.route === 'purchase' && publisher !== null) {
    const name = publisher.publisherName ?? publisher.name;
    return { title, owner: { ...unknown, side: 'publisher', id: publisher.id, name }, notes: [] };
  }
  try {
    const author = await primaryAuthor(db, resolved);
    const owner = author === null ? null : { ...unknown, side: 'author' as const, ...author };
    return { title, owner, notes: [] };
  } catch (err) {
    // 同じ名前の人が 2 人以上いる。別人に付けず、題名などだけを反映する
    if (!(err instanceof HttpError)) throw err;
    return { title, owner: null, notes: [err.message] };
  }
}
