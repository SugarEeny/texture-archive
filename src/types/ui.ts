// UI 型の合成モジュール。実装はドメイン別に3ファイルへ分割されている。
//   - content.ts        作品モデルの土台（Content 判別ユニオンとその材料）
//   - contentDetail.ts  作品詳細 API のレスポンス（ビューアーが読む形）
//   - contentsFilter.ts 一覧の絞り込み・並び替え・一括更新
//   - contentArticle.ts 採録の記事本文から作る下書きの入力
// 依存は content → contentDetail の一方向で、循環は無い。
// 消費側は従来どおり `import type { Content, ... } from '@/types/ui'` のままで良い（後方互換 re-export）。

// defaultFilterState / ラベル表は型ではなく値なので、type 再 export では届かない。
export { defaultFilterState } from './contentsFilter';

export type {
  Creator,
  Tag,
  PurchaseContent,
  SubscriptionContent,
  SocialMediaContent,
  Content,
  VariantGroupMember,
  CardVariantMember
} from './content';

export type {
  ArchiveEntry,
  ContentDetailFile,
  ContentDetailProgress,
  ContentDetailBookmark,
  ContentDetailVariant,
  ContentDetailPriceRecord,
  ContentDetailRelatedItem,
  ContentDetailSeriesItem,
  CompletionListRelation,
  CompletionListConfig,
  CompletionListItem,
  CompletionListResolved,
  ContentDetail
} from './contentDetail';

export type {
  FilterState,
  SortField,
  SortOrder,
  SortItem,
  SortState,
  ContentUpdates
} from './contentsFilter';

export type { ContentArticleInput } from './contentArticle';
