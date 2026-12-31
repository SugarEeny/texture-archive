import type { PrismaClient, Prisma } from '../prismaClient';
import { resolveSourceRoles } from '../creatorRoles/resolveSourceRoles';
import { resolveSiteTerms } from '../siteTerms/resolveSiteTerms';
import { nameWithoutAnnouncement } from '../creatorNameBase';
import { lookupPublisherId, lookupSeriesId } from '../entityResolver';
import { lookupCreatorIdsByStableName } from '../lookupCreatorByName';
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
 * - 人物: 本名一致 ∪ 別名一致が**ちょうど 1 件**のときだけ id。同じ名前が無ければ、末尾の告知
 *   （「名前@C105 土曜東A-01a」など）を除いて引く（`lookupCreatorIdsByStableName`）。
 *   0 件でも 2 件以上でも null（保存時の `resolveCreator` は本名優先で先頭 1 件を採るが、
 *   候補提示で推測すると別人に紐付く）
 * - 作者（primaryCreator）: **サイト上の ID を優先**。`primaryCreatorExternalId` があり、対応表
 *   `CollectedPayeeCreator` に `(platformId, ID)` があれば、その creatorId（名前で別人が引けても ID が勝つ）。
 *   無ければ上の「人物」と同じく名前で引く。名前が無く ID だけでも、対応があれば作る
 * - タグ: `lookupTagIds`（別名 → 本体。別名が複数 id なら全部）。未登録は `[]`。画面が別名を
 *   本来の名前で出せるよう、引けたタグの名前も添える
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
  /** 保存に使う名前。サイトの表記と違うとき（末尾の告知を除いた・告知違いで引けた）だけ */
  creatorName?: string;
}

export interface ResolvedPrimaryCreator {
  /** サイトの表記。ID だけで届いたときは対応先のクリエイターの名前 */
  name: string;
  creatorId: number | null;
  /** 対応表（サイト上の ID）で決まったときだけ 'externalId'。名前で引いたときは持たない */
  matchedBy?: 'externalId';
  /** マスタ上の名前か、末尾の告知を除いた名前。サイトの表記と違うときに、作者欄へこれを入れる（表示 = 保存） */
  creatorName?: string;
}

export interface ResolvedTag {
  name: string;
  /** 別名が複数 id を持てば全部。未登録は空配列 */
  tagIds: number[];
  /** tagIds と同順の、マスタ上の（本来の）名前 */
  tagTitles: string[];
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

interface CreatorByName {
  creatorId: number | null;
  creatorName?: string;
}

/** 同じ名前の人がちょうど 1 人のときだけ id。人物を推測しない（JSDoc 参照） */
async function lookupUniqueCreator(name: string, db: Db): Promise<CreatorByName> {
  const ids = await lookupCreatorIdsByStableName(name, db);
  const creatorId = ids.length === 1 ? (ids[0] as number) : null;
  const base = nameWithoutAnnouncement(name);
  const master =
    creatorId === null
      ? null
      : await db.creator.findUnique({ where: { id: creatorId }, select: { name: true } });
  // 別名で引けた人は、これまでどおりサイトの表記のまま出す
  const isSamePerson = master !== null && nameWithoutAnnouncement(master.name) === base;
  const creatorName = isSamePerson ? master.name : base;
  return creatorName === name.normalize('NFC').trim() ? { creatorId } : { creatorId, creatorName };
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

/** タグ名を `names` と同順で解決する。名前は id が出そろってから 1 回でまとめて引く */
async function lookupTags(names: readonly string[], db: Db): Promise<ResolvedTag[]> {
  const idsByName = await lookupByName(names, (name) => lookupTagIds(name, db));
  const ids = [...new Set([...idsByName.values()].flat())];
  const rows =
    ids.length === 0
      ? []
      : await db.tag.findMany({ where: { id: { in: ids } }, select: { id: true, title: true } });
  const titleById = new Map(rows.map((t) => [t.id, t.title]));
  return names.map((name) => {
    // 引いている間に消えたタグは落とす（tagIds と tagTitles の並びをずらさない）
    const tagIds = (idsByName.get(name) ?? []).filter((id) => titleById.has(id));
    return { name, tagIds, tagTitles: tagIds.map((id) => titleById.get(id) as string) };
  });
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
  byName: Map<string, CreatorByName>
): ResolvedPrimaryCreator | null {
  if (remembered) {
    return {
      name: name ?? remembered.name,
      creatorId: remembered.id,
      matchedBy: 'externalId',
      creatorName: remembered.name
    };
  }
  return name === undefined ? null : { name, ...(byName.get(name) ?? { creatorId: null }) };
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
    creatorByName,
    rememberedCreator,
    tags,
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
    lookupByName(creatorNames, (name) => lookupUniqueCreator(name, db)),
    lookupRememberedCreator(db, platformId, primaryCreatorExternalId),
    lookupTags(tagNames, db),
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
      ...(creatorByName.get(c.name) ?? { creatorId: null })
    })),
    primaryCreator: toPrimaryCreator(primaryCreator, rememberedCreator, creatorByName),
    tags,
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
