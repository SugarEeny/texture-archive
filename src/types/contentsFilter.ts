// 作品一覧の絞り込み・並び替え・一括更新の型。
// 表示側の型（content.ts / contentDetail.ts）には依存しない。

import type { DatePreset } from '../utils/contentsFilter/datePresets';

export interface FilterState {
  contentTypes: string[];
  maturityRatings: string[];
  platformTypes: ('purchase' | 'subscription' | 'social_media')[];
  platformIds: number[];
  includeTags: number[];
  excludeTags: number[];
  tagMode: 'or' | 'and';
  progress: ('none' | 'partial' | 'completed')[];
  purchaseDateFrom: string | null;
  purchaseDateTo: string | null;
  /** 相対の期間の印。指定中は from/to にその日の日付が入る（URL には印だけを書く） */
  purchaseDatePreset: DatePreset | null;
  releaseDateFrom: string | null;
  releaseDateTo: string | null;
  releaseDatePreset: DatePreset | null;
  scoreMin: number | null;
  scoreMax: number | null;
  scoreUnset: boolean;
  priceMin: number | null;
  priceMax: number | null;
  /** マイリスト絞り込み。null = 絞り込みなし。単一選択（複数リストの AND/OR は持たない） */
  list: number | null;
}

export const defaultFilterState: FilterState = {
  contentTypes: [],
  maturityRatings: [],
  platformTypes: [],
  platformIds: [],
  includeTags: [],
  excludeTags: [],
  tagMode: 'or',
  progress: [],
  purchaseDateFrom: null,
  purchaseDateTo: null,
  purchaseDatePreset: null,
  releaseDateFrom: null,
  releaseDateTo: null,
  releaseDatePreset: null,
  scoreMin: null,
  scoreMax: null,
  scoreUnset: false,
  priceMin: null,
  priceMax: null,
  list: null
};

export type SortField =
  | 'date'
  | 'releaseDate'
  | 'price'
  | 'rating'
  | 'accessedAt'
  | 'title'
  | 'createdAt'
  | 'updatedAt'
  // シリーズ個別ページ専用。作品一覧全体のソート軸（SORT_FIELD_CONFIGS）には出さない
  | 'volNumber'
  // ゴミ箱（trash=true）専用。通常一覧では deletedAt が全件 null なので候補に出さない
  | 'deletedAt'
  // マイリスト絞り込み中のみ意味を持つ。Content.orderBy では表現できず、
  // サーバー側は中間テーブル起点の逆向きクエリが担当する
  | 'listOrder';

export type SortOrder = 'asc' | 'desc';

export interface SortItem {
  field: SortField;
  order: SortOrder;
}

export type SortState = SortItem[];

export interface ContentUpdates {
  title?: string;
  volNumber?: number | null;
  publisherName?: string;
  seriesName?: string;
  platformId?: number | null; // ID-based
  externalId?: string | null;
  url?: string | null;
  creators?: { roleId: string; name: string }[]; // roleId for creator type
  creatorMode?: 'add' | 'remove' | 'overwrite';
  tags?: string[];
  tagMode?: 'add' | 'remove' | 'overwrite';
  contentType?: string | null;
  maturityRating?: string | null;
  thumbnailPath?: string;
  releaseDate?: string | null; // ISO 8601
  purchaseDate?: string | null; // ISO 8601
  accessedAt?: string | null; // ISO 8601
  price?: number | null;
  rating?: number | null;
  /** 作品の綴じ方向。null = 未設定へ戻す（cbz の ComicInfo / ユーザー設定へ委ねる） */
  readingDirection?: 'rtl' | 'ltr' | null;
}
