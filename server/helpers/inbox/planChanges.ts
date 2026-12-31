import type { Prisma } from '../prismaClient';
import type { ExtractedMetadata } from '../../../src/utils/fileMetadata/types';
import type { MetadataPatch } from '../../../src/utils/fileMetadata/applyMetadataImport';
import type { ContentUpdateBody } from '../../routes/contents/updateSchema';
import type { ApplyOptions, PlanChange, RowWrite } from './applyPlanTypes';
import { UNKNOWN_OWNER_NAME } from '../folderImport/newContentValues';
import { dateLabel, descriptionExcerpt, hasValue, replaceInfo } from './planChangeValues';
import { buildPriceChanges } from './planPriceChanges';
import type { OwnerReplacement, ProvisionalState } from './provisionalValues';

/**
 * `patch`（`applyMetadataImport` の結果）から、画面へ見せる変更点（`changes`）と
 * 実際の書き込み指示（`update` / `paid` / `list` / `description` / `thumbnailPath`）を組み立てる。
 * **判断（何を入れてよいか）は既に `patch` に確定済み** — ここは項目ごとに写し替えるだけ。
 *
 * `changes` の各項目には `replaces`（作品に既にある値を置き換えるか）と、置き換えるときだけ
 * `before`（置き換え前の値の表示文字列）を添える。既定モードは常に空欄補完なので `replaces` は
 * 常に false（`buildInitialSelection` が現在値のある欄を最初から選ばせない）。
 * 例外はフォルダからの取り込みで仮に入れた題名と「不明」（`provisionalValues.ts`）で、既定モードでも置き換える。
 */

// **Prisma 型をそのまま持ち込まない最小の入力形**（`contentMapper/shared.ts` と同じ方針）。
// `ContentRow` の該当フィールドは構造的にこれを満たすので実データはそのまま渡せる一方、
// 純関数テストは Prisma.Decimal を作らずに素の number でフィクスチャを組める。

export interface AssignmentEntry {
  contentCreatorAssignments: {
    creatorId: number;
    creatorTypeId: string;
    creator: { name: string };
  }[];
  contentTagAssignments: { tagId: number; tag: { title: string } }[];
}

export interface PriceRecordEntry {
  id: string;
  priceType: string;
  price: Prisma.Decimal | number | string | null;
  currency: string;
}

/** 基本情報の現在値（表示用）。`planRow.ts` の `currentValuesOf` の文字列 + マスタの名前 */
export interface BasicInfoCurrent {
  title: string;
  publisherName: string;
  seriesName: string;
  volNumber: string;
  releaseDate: string;
  /** 作品の日時（UTC の ISO）。時刻なしは null */
  releasedAt: string | null;
  url: string;
  contentTypeName: string;
  maturityRatingName: string;
}

/** タイトル〜レーティングまでの基本情報。1項目 = 1つの update フィールド + 1つの changes */
function buildBasicInfoChanges(
  patch: MetadataPatch,
  current: BasicInfoCurrent,
  overwrite: boolean,
  isTitleProvisional: boolean
): {
  update: ContentUpdateBody;
  changes: PlanChange[];
} {
  const update: ContentUpdateBody = {};
  const changes: PlanChange[] = [];
  if (patch.title !== undefined) {
    update.title = patch.title;
    changes.push({
      key: 'title',
      value: patch.title,
      ...replaceInfo(overwrite || isTitleProvisional, current.title)
    });
  }
  if (patch.publisherName !== undefined) {
    update.purchase = { publisher: { id: patch.publisherId ?? null, name: patch.publisherName } };
    changes.push({
      key: 'publisher',
      value: patch.publisherName,
      ...replaceInfo(overwrite, current.publisherName)
    });
  }
  if (patch.seriesName !== undefined) {
    update.seriesName = patch.seriesName;
    changes.push({
      key: 'series',
      value: patch.seriesName,
      ...replaceInfo(overwrite, current.seriesName)
    });
  }
  if (patch.volNumber !== undefined) {
    update.volNumber = Number(patch.volNumber);
    changes.push({
      key: 'volNumber',
      value: patch.volNumber,
      ...replaceInfo(overwrite, current.volNumber)
    });
  }
  if (patch.releaseDate !== undefined) {
    update.releaseDate = patch.releaseDate;
    // 日付だけなら releaseDate だけ送る（時刻の扱いは releaseColumns が決める）
    if (patch.releasedAt !== undefined) update.releasedAt = patch.releasedAt;
    const info = replaceInfo(overwrite, current.releaseDate);
    changes.push({
      key: 'releaseDate',
      value: dateLabel(patch.releaseDate),
      ...info,
      // サーバーは TZ を読めないので時刻は文字列にせず、瞬間のまま渡す（端末の TZ で整形するのは画面）
      ...(patch.releasedAt !== undefined ? { releasedAt: patch.releasedAt } : {}),
      ...(info.replaces && current.releasedAt ? { beforeReleasedAt: current.releasedAt } : {})
    });
  }
  if (patch.url !== undefined) {
    update.url = patch.url;
    changes.push({ key: 'url', value: patch.url, ...replaceInfo(overwrite, current.url) });
  }
  if (patch.contentTypeId !== undefined) {
    update.contentTypeId = patch.contentTypeId;
    changes.push({
      key: 'contentType',
      value: patch.contentTypeId,
      ...replaceInfo(overwrite, current.contentTypeName)
    });
  }
  if (patch.maturityRatingId !== undefined) {
    update.maturityRatingId = patch.maturityRatingId;
    changes.push({
      key: 'maturityRating',
      value: patch.maturityRatingId,
      ...replaceInfo(overwrite, current.maturityRatingName)
    });
  }
  return { update, changes };
}

/**
 * タグ・クレジット。`applyMetadataImport` が「既存 + 追加」を返す（追加が無ければ undefined）。
 * **追加のみで既存を消さない**ので、上書きモードでも `replaces` は常に false（before も無し）
 */
function buildAssignmentChanges(
  patch: MetadataPatch,
  content: AssignmentEntry
): { update: ContentUpdateBody; changes: PlanChange[] } {
  const update: ContentUpdateBody = {};
  const changes: PlanChange[] = [];
  if (patch.creators !== undefined) {
    update.creators = patch.creators;
    update.creatorMode = 'overwrite';
    const added = patch.creators.length - content.contentCreatorAssignments.length;
    changes.push({ key: 'creators', value: `+${added}`, replaces: false });
  }
  if (patch.tags !== undefined) {
    update.tags = patch.tags;
    update.tagMode = 'overwrite';
    const added = patch.tags.length - content.contentTagAssignments.length;
    changes.push({ key: 'tags', value: `+${added}`, replaces: false });
  }
  return { update, changes };
}

/** 「不明」の持ち主の置き換え。作者だったときは、クレジットに残る「不明」の行も外す */
function buildOwnerReplacement(
  { side, id, name, route, unknownAuthorId }: OwnerReplacement,
  patch: MetadataPatch,
  content: AssignmentEntry
): { update: ContentUpdateBody; change: PlanChange } {
  const change: PlanChange = {
    key: 'publisher',
    value: name,
    ...replaceInfo(true, UNKNOWN_OWNER_NAME)
  };
  if (route === 'purchase') return { update: { purchase: { [side]: { id, name } } }, change };
  const credits =
    patch.creators ??
    content.contentCreatorAssignments.map((a) => ({
      id: a.creatorId,
      name: a.creator.name,
      roleId: a.creatorTypeId
    }));
  return {
    update: {
      [route]: { authorName: name, ...(id === null ? {} : { authorId: id }) },
      creators: credits.filter((credit) => credit.id !== unknownAuthorId),
      creatorMode: 'overwrite'
    },
    change
  };
}

/** 紹介文。Content.description へ書く（既存の本文があれば置き換える） */
function buildDescriptionChange(
  patch: MetadataPatch,
  existingDescription: string | null,
  overwrite: boolean
): { changes: PlanChange[]; description: RowWrite['description'] } {
  if (patch.description === undefined) return { changes: [], description: null };
  const description = patch.description;
  const existingBody = existingDescription ?? undefined;
  const replaces = overwrite && existingBody !== undefined && hasValue(existingBody);
  const change: PlanChange = {
    key: 'description',
    value: '紹介文',
    replaces,
    ...(replaces && existingBody !== undefined ? { before: descriptionExcerpt(existingBody) } : {})
  };
  return { changes: [change], description };
}

/**
 * サムネイル。data 相対の採録サムネイルのパスをそのまま書き込み指示へ渡す。
 * 画像は文字で表せないため `before` は付けない（`replaces` だけで警告枠にするかを決める）
 */
function buildThumbnailChange(
  patch: MetadataPatch,
  collectedThumbnailPath: string | null,
  overwrite: boolean,
  hasExistingThumbnail: boolean
): { changes: PlanChange[]; thumbnailPath: string | null } {
  const thumbnailPath = patch.thumbnailUrl !== undefined ? collectedThumbnailPath : null;
  if (!thumbnailPath) return { changes: [], thumbnailPath: null };
  const replaces = overwrite && hasExistingThumbnail;
  return {
    changes: [{ key: 'thumbnail', value: '商品ページの画像', replaces }],
    thumbnailPath
  };
}

export interface BuildPlanChangesParams {
  patch: MetadataPatch;
  /** 「入らなかった」notes の判定に使う採録側の生データ（patch は選択後の結果なので別に渡す） */
  metadataPurchase: ExtractedMetadata['purchase'];
  content: AssignmentEntry & { priceRecords: PriceRecordEntry[]; description: string | null };
  /** 基本情報の現在値（表示用）。上書きモードで置き換える前の値を before に出すために使う */
  current: BasicInfoCurrent;
  collectedThumbnailPath: string | null;
  options: ApplyOptions;
  /** price の note 判定・replaces 判定に使う作品の現在値 */
  hasPaidPrice: boolean;
  /** thumbnail の replaces 判定に使う作品の現在値 */
  hasThumbnail: boolean;
  provisional: ProvisionalState;
}

export interface PlanChangesResult {
  update: ContentUpdateBody;
  changes: PlanChange[];
  notes: string[];
  paid: RowWrite['paid'];
  list: RowWrite['list'];
  description: RowWrite['description'];
  thumbnailPath: string | null;
}

/** 項目グループごとの純関数を束ねる。changes の並び順は元の実装と同じにする */
export function buildPlanChanges(params: BuildPlanChangesParams): PlanChangesResult {
  const {
    patch,
    metadataPurchase,
    content,
    current,
    collectedThumbnailPath,
    options,
    hasPaidPrice,
    hasThumbnail,
    provisional
  } = params;
  const basic = buildBasicInfoChanges(
    patch,
    current,
    options.overwrite,
    provisional.title !== null
  );
  const assignments = buildAssignmentChanges(patch, content);
  // 上書きモードでサークルを書くときは、そちらで置き換わる
  const owner =
    provisional.owner !== null && options.fields.publisher && patch.publisherName === undefined
      ? buildOwnerReplacement(provisional.owner, patch, content)
      : null;
  const price = buildPriceChanges(patch, metadataPurchase, content, options, hasPaidPrice);
  const description = buildDescriptionChange(patch, content.description, options.overwrite);
  const thumbnail = buildThumbnailChange(
    patch,
    collectedThumbnailPath,
    options.overwrite,
    hasThumbnail
  );

  return {
    update: { ...basic.update, ...assignments.update, ...owner?.update },
    changes: [
      ...basic.changes,
      ...(owner === null ? [] : [owner.change]),
      ...assignments.changes,
      ...price.changes,
      ...description.changes,
      ...thumbnail.changes
    ],
    notes: [...price.notes, ...(options.fields.publisher ? provisional.notes : [])],
    paid: price.paid,
    list: price.list,
    description: description.description,
    thumbnailPath: thumbnail.thumbnailPath
  };
}
