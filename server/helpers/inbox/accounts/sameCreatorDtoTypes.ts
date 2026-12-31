/**
 * 「同じ人かもしれない組」（`/inbox/creators/same`）の要求と応答の型。
 * サーバーの他のモジュールを値では import しない純粋な型ファイル（フロントの API クライアントも同じ型を import する）
 */

/** 一度に「別の人」にできる人数。組は 2 人ずつ保存するので、人数の 2 乗で行が増える */
export const SEPARATE_CREATORS_LIMIT = 50;

export interface SameCreatorAccountDto {
  platformName: string;
  externalId: string;
  /** 同じ人とみなした手がかりのアカウントか */
  evidence: boolean;
}

export interface SameCreatorDto {
  id: number;
  name: string;
  distinguishingText: string | null;
  iconPath: string | null;
  /** マスタの一覧と同じ数え方の件数 */
  usageCount: number;
  accounts: SameCreatorAccountDto[];
}

/** 同じ人とみなした理由。site = サイト自身が示す同一 / link = 互いのリンク */
export type SameCreatorReason =
  { basis: 'site'; fromPlatform: string; toPlatform: string } | { basis: 'link' };

export interface SameCreatorGroupDto {
  /** 件数の多い順。2 人以上 */
  creators: SameCreatorDto[];
  reasons: SameCreatorReason[];
}

/** 「別の人」と決めた 2 人 */
export type SeparatePairDto = [
  { id: number; name: string; distinguishingText: string | null },
  { id: number; name: string; distinguishingText: string | null }
];

export interface SameCreatorsResponse {
  groups: SameCreatorGroupDto[];
  /** 決めたのが新しい順 */
  separated: SeparatePairDto[];
}

export interface SeparateCreatorsRequest {
  creatorIds: number[];
  /** false = もう一度案内に出す */
  separate: boolean;
}
