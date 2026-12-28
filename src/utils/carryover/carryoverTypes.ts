// 「タイトルが似た既存作品からフォーム値を引き継ぐ」機能の型定義。
// 純粋関数層（buildCarryoverRows / applyCarryoverSelection）が共有する。

import type { PlatformType } from '../../services/api/types';
import type { PurchaseOwnerKind } from '../purchaseOwner';

export type CarryoverFieldId =
  | 'creators'
  | 'tags'
  | 'seriesName'
  | 'publisher'
  | 'author'
  | 'contentTypeId'
  | 'maturityRatingId'
  | 'platformId';

/** モーダルに並べる1行 */
export interface CarryoverRow {
  field: CarryoverFieldId;
  /** 「クレジット」「タグ」等の項目名 */
  label: string;
  /** 引き継ぐ値の表示文字列 */
  nextLabel: string;
  /** 現在フォームに入っている値の表示。未入力なら空文字 */
  currentLabel: string;
  /** 現在値が空なら true（＝初期チェック ON） */
  defaultChecked: boolean;
  /** 持ち主の側が入れ替わるときの注記（警告色）。選ぶと外れる側を名指す。持ち主の行だけ */
  note?: string;
}

/** 受け取り側フォームの現在値 */
export interface CarryoverCurrent {
  creators: { id: number | null; name: string; roleId: string }[];
  tags: { id: number | null; name: string; primaryParentTitle?: string | null }[];
  seriesName?: string;
  publisherName?: string;
  authorName?: string;
  /** 買い切りページで今選んでいる持ち主の種類と、その作者側の値（publisherName はサークル側の値） */
  ownerKind?: PurchaseOwnerKind;
  purchaseAuthorName?: string;
  contentTypeId: string;
  maturityRatingId: string;
  platformId: number | '';
}

/** 受け取り側の環境。マスタに存在しない id を掴ませないための照合表 */
export interface CarryoverContext {
  /** 追加先ページのプラットフォーム種別 */
  target: PlatformType;
  /** ページが今許している作品形式（compatibleContentTypes 由来） */
  allowedContentTypes: { id: string; name: string }[];
  maturityRatings: { id: string; name: string }[];
  platforms: { id: string; name: string; type: PlatformType }[];
  creatorTypes: { id: string; name: string }[];
}

/** 反映時にフォームへ当てる差分 */
export interface CarryoverPatch {
  creators?: { id: number | null; name: string; roleId: string }[];
  tags?: { id: number | null; name: string; primaryParentTitle?: string | null }[];
  seriesName?: string;
  publisher?: { id: number; name: string };
  author?: { id: number; name: string };
  contentTypeId?: string;
  maturityRatingId?: string;
  platformId?: number;
}
