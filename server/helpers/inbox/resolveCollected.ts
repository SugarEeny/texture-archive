import type { PrismaClient, Prisma } from '../prismaClient';
import { resolveSourceRoles } from '../creatorRoles/resolveSourceRoles';
import { resolveSiteTerms } from '../siteTerms/resolveSiteTerms';
import { lookupCreatorIds, lookupPublisherId, lookupSeriesId } from '../entityResolver';
import { lookupTagIds } from '../tagResolver';
import type { CollectedPayload } from './collectedSchema';

/**
 * 採録の payload を**今のマスタへ突き合わせる**（候補提示専用。**何も書かない**）。
 *
 * `GET /inbox/collected/:id/resolved` が返す `resolved` の中身。取り込みダイアログは
 * これを既定値として見せるだけで、マスタへ書くのは常に人が確定した後。だからここは
 * 保存時の resolve*（引いて無ければ作る）ではなく lookup*（引くだけ）を使う。
 *
 * 規則（`docs/inbox-extension.md` の「採録の解決結果」と対）:
 * - 役割: 対応表 `CreatorRoleAlias` で引けたものだけ（サーバ A の `resolveSourceRoles`。
 *   入力と同順の配列なので index で突き合わせる）。無ければ null ＝ 未割当として人に出す
 * - 人物: 本名一致 ∪ 別名一致（`lookupCreatorIds`）が**ちょうど 1 件**のときだけ id。
 *   0 件でも 2 件以上でも null（保存時の `resolveCreator` は本名優先で先頭 1 件を採るが、
 *   候補提示で推測すると別人に紐付く）
 * - 作者（primaryCreator）: **サイト上の ID を優先**。`primaryCreatorExternalId` があり、対応表
 *   `CollectedPayeeCreator` に `(platformId, ID)` があれば、その creatorId（名前で別人が引けても ID が勝つ）。
 *   無ければ上の「人物」と同じく名前で引く。名前が無く ID だけでも、対応があれば作る
 * - タグ: `lookupTagIds`（別名 → 本体。別名が複数 id なら全部）。未登録は `[]`
 * - 出版社（publisher）: **サイト上の ID を優先**。`publisherExternalId` があり、対応表
 *   `CollectedSitePublisher` に `(platformId, ID)` があれば、その publisherId（名前で別団体が引けても ID が勝つ）。
 *   名前が無く ID だけでも、対応があれば作る。無ければ下の名前引き
 * - 出版社 / シリーズ: NFC 名前完全一致。本名に無ければ別名表も引く（`lookupPublisherId` /
 *   `lookupSeriesId` の解決順「本名 → 別名」）
 * - 作品形式 / レーティング: 対応表 `SiteTermAlias`（サーバ S3 の `resolveSiteTerms`）で
 *   kind ごとに引く。役割と同じく未登録は null（既定へ倒さない）
 */

/** $transaction の中からも呼べるようにトランザクションクライアントも受ける（tagResolver.ts と同じ） */
type Db = PrismaClient | Prisma.TransactionClient;

export interface ResolvedCreator {
  name: string;
  sourceRole: string;
  /** 対応表で引けた `CreatorType.id`。無ければ null（未割当） */
  roleId: string | null;
  /** 同名がちょうど 1 件のときだけ。null は「id 無しで名前だけ渡す」（既存の `{ id, name }` 規約） */
  creatorId: number | null;
}

export interface ResolvedPrimaryCreator {
  /** サイトの表記。ID だけで届いたときは対応先のクリエイターの名前 */
  name: string;
  creatorId: number | null;
  /** 対応表（サイト上の ID）で決まったときだけ 'externalId'。名前で引いたときは持たない */
  matchedBy?: 'externalId';
  /** ID で決まったときのマスタ上のクリエイターの名前。フォームの作者欄にはこれが入る（表示 = 保存） */
  creatorName?: string;
}

export interface ResolvedTag {
  name: string;
  /** 別名が複数 id を持てば全部。未登録は空配列 */
  tagIds: number[];
}

export interface ResolvedNamed {
  name: string;
  id: number | null;
}

/** series と共用の `ResolvedNamed` に ID 由来の情報を足したもの（series には持たせない） */
export type ResolvedPublisher = ResolvedNamed & {
  /** 対応表（サイト上の ID）で決まったときだけ 'externalId'。名前で引いたときは持たない */
  matchedBy?: 'externalId';
  /** ID で決まったときのマスタ上のパブリッシャーの名前。フォームの出版社欄にはこれが入る（表示 = 保存） */
  publisherName?: string;
};

export interface ResolvedWorkFormat {
  name: string;
  /** 対応表で引けた `ContentType.id`。無ければ null（未割当） */
  contentTypeId: string | null;
}

export interface ResolvedAgeRating {
  name: string;
  /** 対応表で引けた `MaturityRating.id`。無ければ null（未割当） */
  maturityRatingId: string | null;
}

export interface ResolvedPayload {
  /** `payload.creators` と同順 */
  creators: ResolvedCreator[];
  primaryCreator: ResolvedPrimaryCreator | null;
  /** `payload.tagNames` と同順 */
  tags: ResolvedTag[];
  publisher: ResolvedPublisher | null;
  series: ResolvedNamed | null;
  /** payload.workFormat が無ければ null */
  workFormat: ResolvedWorkFormat | null;
  /** payload.ageRating が無ければ null */
  ageRating: ResolvedAgeRating | null;
}

/** 同名がちょうど 1 件のときだけ id。人物を推測しない（JSDoc 参照） */
async function lookupUniqueCreatorId(name: string, db: Db): Promise<number | null> {
  const ids = await lookupCreatorIds(name, db);
  return ids.length === 1 ? (ids[0] as number) : null;
}

/**
 * 名前ごとの lookup を**重複を畳んで**並列に投げ、名前 → 結果の Map を返す。
 * 同じ人が 2 つの役割で並ぶ・同じタグ名が重複する payload で同じクエリを 2 回撃たないため。
 */
async function lookupByName<T>(
  names: readonly string[],
  lookup: (name: string) => Promise<T>
): Promise<Map<string, T>> {
  const unique = [...new Set(names)];
  const results = await Promise.all(unique.map(lookup));
  return new Map(unique.map((name, i) => [name, results[i] as T]));
}

/** 覚えた対応（`(platformId, 外部 ID)` → クリエイター）。無ければ null */
function lookupRememberedCreator(
  db: Db,
  platformId: number,
  externalId: string | undefined
): Promise<{ id: number; name: string } | null> {
  if (externalId === undefined) return Promise.resolve(null);
  return db.collectedPayeeCreator
    .findUnique({
      where: { platformId_payeeExternalId: { platformId, payeeExternalId: externalId } },
      select: { creator: { select: { id: true, name: true } } }
    })
    .then((row) => row?.creator ?? null);
}

/** 覚えた対応（`(platformId, 外部 ID)` → パブリッシャー）。無ければ null */
function lookupRememberedPublisher(
  db: Db,
  platformId: number,
  externalId: string | undefined
): Promise<{ id: number; name: string } | null> {
  if (externalId === undefined) return Promise.resolve(null);
  return db.collectedSitePublisher
    .findUnique({
      where: { platformId_publisherExternalId: { platformId, publisherExternalId: externalId } },
      select: { publisher: { select: { id: true, name: true } } }
    })
    .then((row) => row?.publisher ?? null);
}

function toPublisher(
  name: string | undefined,
  remembered: { id: number; name: string } | null,
  idByName: number | null
): ResolvedPublisher | null {
  if (remembered) {
    return {
      name: name ?? remembered.name,
      id: remembered.id,
      matchedBy: 'externalId',
      publisherName: remembered.name
    };
  }
  return name === undefined ? null : { name, id: idByName };
}

function toPrimaryCreator(
  name: string | undefined,
  remembered: { id: number; name: string } | null,
  idByName: Map<string, number | null>
): ResolvedPrimaryCreator | null {
  if (remembered) {
    return {
      name: name ?? remembered.name,
      creatorId: remembered.id,
      matchedBy: 'externalId',
      creatorName: remembered.name
    };
  }
  return name === undefined ? null : { name, creatorId: idByName.get(name) ?? null };
}

export async function resolveCollectedPayload(
  db: Db,
  platformId: number,
  payload: CollectedPayload
): Promise<ResolvedPayload> {
  const {
    creators,
    tagNames,
    primaryCreator,
    primaryCreatorExternalId,
    publisher,
    publisherExternalId,
    seriesName,
    workFormat,
    ageRating
  } = payload;
  const creatorNames = [
    ...creators.map((c) => c.name),
    ...(primaryCreator ? [primaryCreator] : [])
  ];

  // 互いに独立なので並列に引く（server-performance: Promise.all）。workFormat / ageRating は
  // 高々 1 件なので配列化して resolveSiteTerms に渡す（無ければ空配列 = クエリを撃たない）
  const [
    roleIds,
    creatorIdByName,
    rememberedCreator,
    tagIdsByName,
    rememberedPublisher,
    publisherId,
    seriesId,
    workFormatIds,
    ageRatingIds
  ] = await Promise.all([
    resolveSourceRoles(
      db,
      platformId,
      creators.map((c) => c.sourceRole)
    ),
    lookupByName(creatorNames, (name) => lookupUniqueCreatorId(name, db)),
    lookupRememberedCreator(db, platformId, primaryCreatorExternalId),
    lookupByName(tagNames, (name) => lookupTagIds(name, db)),
    lookupRememberedPublisher(db, platformId, publisherExternalId),
    publisher === undefined ? null : lookupPublisherId(publisher, db),
    seriesName === undefined ? null : lookupSeriesId(seriesName, db),
    resolveSiteTerms(db, platformId, 'workFormat', workFormat === undefined ? [] : [workFormat]),
    resolveSiteTerms(db, platformId, 'ageRating', ageRating === undefined ? [] : [ageRating])
  ]);

  return {
    creators: creators.map((c, i) => ({
      name: c.name,
      sourceRole: c.sourceRole,
      roleId: roleIds[i] ?? null,
      creatorId: creatorIdByName.get(c.name) ?? null
    })),
    primaryCreator: toPrimaryCreator(primaryCreator, rememberedCreator, creatorIdByName),
    tags: tagNames.map((name) => ({ name, tagIds: tagIdsByName.get(name) ?? [] })),
    publisher: toPublisher(publisher, rememberedPublisher, publisherId),
    series: seriesName === undefined ? null : { name: seriesName, id: seriesId },
    workFormat:
      workFormat === undefined
        ? null
        : { name: workFormat, contentTypeId: workFormatIds[0] ?? null },
    ageRating:
      ageRating === undefined
        ? null
        : { name: ageRating, maturityRatingId: ageRatingIds[0] ?? null }
  };
}
