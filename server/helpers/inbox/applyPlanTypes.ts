import { Prisma } from '../prismaClient';
import type { ContentUpdateBody } from '../../routes/contents/updateSchema';
// 画面と共有する形は Prisma 非依存のファイルに置く（フロントが import するため）
export type {
  ApplyFieldSwitches,
  ApplyOptions,
  ApplyFilter,
  PlanChange,
  RowPlan
} from './applyDtoTypes';
export { ALL_FIELDS } from './applyDtoTypes';
import type { RowPlan } from './applyDtoTypes';

// 一括反映の型と、材料を引くための select。**規則は planRow.ts / 問い合わせは applyPlan.ts**。
// 3 つに分けてあるのは行数規約（サーバ 400 行）のためで、境界は「型 / 判断 / 入出力」。

/** 適用側が書くための指示。計画の応答には含めない（画面は changes だけ見る） */
export interface RowWrite {
  contentId: number;
  collectedId: number;
  /** `applyContentUpdate` へそのまま渡す（作品の書き込みは経路を1つにする） */
  update: ContentUpdateBody | null;
  /** 購入価格。既存があれば recordId を上書き、無ければ作る */
  paid: {
    price: number;
    currency: string;
    acquiredAt: Date;
    /** false なら acquiredAt は暦の日付（時刻不明）。省略は時刻あり */
    acquiredTimeKnown?: boolean;
    recordId: string | null;
  } | null;
  list: { price: number; currency: string; recordId: string | null } | null;
  /** 紹介文の本文（Content.description へ書く）。書かないなら null */
  description: string | null;
  /** data 相対の採録サムネイルのパス */
  thumbnailPath: string | null;
  /** 取り込み印（CollectedMetadata.priceRecordId）を張るか */
  linkPurchase: boolean;
}

export interface PlannedRow {
  plan: RowPlan;
  write: RowWrite;
}

export const COLLECTED_SELECT = {
  id: true,
  platformId: true,
  platform: { select: { name: true } },
  externalId: true,
  url: true,
  payload: true,
  missing: true,
  thumbnailPath: true,
  moduleVersion: true,
  collectedAt: true,
  receivedAt: true,
  purchasedAt: true,
  purchasedTimeKnown: true,
  price: true,
  currency: true,
  priceRecordId: true
} satisfies Prisma.CollectedMetadataSelect;

export type CollectedRow = Prisma.CollectedMetadataGetPayload<{ select: typeof COLLECTED_SELECT }>;

export const CONTENT_SELECT = {
  id: true,
  platformId: true,
  externalId: true,
  title: true,
  volNumber: true,
  releaseDate: true,
  releasedAt: true,
  url: true,
  contentTypeId: true,
  // 作品形式の互換判定（アップロード済みか）に使う
  path: true,
  maturityRatingId: true,
  thumbnailPath: true,
  deletedAt: true,
  series: { select: { id: true, title: true } },
  // 置き換え前の値（PlanChange.before）の表示名に使う。id は既に平坦フィールドで持っている
  contentType: { select: { name: true } },
  maturityRating: { select: { name: true } },
  contentPurchase: {
    select: { authorId: true, publisher: { select: { id: true, name: true } } }
  },
  // フォルダからの取り込みで「不明」のまま残っているかを見る
  contentSubscription: { select: { author: { select: { id: true, name: true } } } },
  contentSocialMedia: { select: { author: { select: { id: true, name: true } } } },
  contentCreatorAssignments: {
    select: { creatorId: true, creatorTypeId: true, creator: { select: { name: true } } }
  },
  contentTagAssignments: { select: { tagId: true, tag: { select: { title: true } } } },
  // price/currency は before（置き換え前の金額）の表示用。この口は contents:write の範囲で
  // money:read の境界（/inbox/collected 系）とは別（server/routes/inbox.test.ts 参照）
  priceRecords: { select: { id: true, priceType: true, price: true, currency: true } },
  // 紹介文は作品の列。全体 omit なので select で明示して取る
  description: true
} satisfies Prisma.ContentSelect;

export type ContentRow = Prisma.ContentGetPayload<{ select: typeof CONTENT_SELECT }>;
