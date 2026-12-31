import type { SeriesCredit } from '../../../server/helpers/seriesProfile';

export interface PaginatedResponse<T> {
  items: T[];
  totalCount: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

export interface ContentType {
  id: string;
  name: string;
}

export interface MasterData {
  contentTypes: ContentType[];
  archiveTypes: { id: string; name: string }[];
  archiveTypeAssignments: {
    contentTypeId: string;
    archiveTypeId: string;
    isDefault: boolean;
  }[];
  maturityRatings: { id: string; name: string }[];
  creatorTypes: { id: string; name: string }[];
  platforms: {
    id: string;
    name: string;
    type: 'purchase' | 'subscription' | 'social_media';
    /** エンティティアイコンの保存先（`entityIconUrl` で URL にする）。未設定は null */
    iconPath?: string | null;
  }[];
  /** 同名別人も 1 人ずつ入る。見分けるために区別用テキストを持つ */
  creatorsWithId: { id: number; name: string; distinguishingText: string | null }[];
}

export interface SeriesWithUsage {
  id: number;
  title: string;
  usageCount: number;
  /** 別名（サーバーは 0 件でも必ず配列で返す）。編集ダイアログの初期値に使う */
  aliases: string[];
}

export interface PublisherWithUsage {
  id: number;
  name: string;
  /** 読み（サイトの表記のまま） */
  nameReading: string | null;
  iconPath: string | null;
  usageCount: number;
  /** 外部リンク（0件でも空配列）。編集ダイアログの初期値に使う */
  links: EntityLink[];
  /** 別名（サーバーは 0 件でも必ず配列で返す） */
  aliases: string[];
}

export interface CreatorWithUsage {
  id: number;
  name: string;
  distinguishingText: string | null;
  iconPath: string | null;
  /** カバー画像の保存先。無ければ null。URL は `creatorCoverUrl` で組む */
  coverPath: string | null;
  /** 成人向け。null=未設定 / true=あり / false=なし */
  adult: boolean | null;
  usageCount: number;
  /** 外部リンク（0件でも空配列）。編集ダイアログの初期値に使う */
  links: EntityLink[];
  /** 別名（サーバーは 0 件でも必ず配列で返す） */
  aliases: string[];
  /** 担当したことのある役割（creatorTypeId）。重複なし・昇順。0件なら空配列 */
  roleIds: string[];
}

export interface SubscriptionPlanWithUsage {
  id: number;
  name: string;
  tier: number;
  authorId: number;
  archivedAt: string | null;
  usageCount: number;
  /** 横長バナー画像の保存先（`subscription-plans/<id>/banner-<hash12>.<ext>`）。無ければ null。URL は `subscriptionPlanBannerUrl` で組む */
  bannerPath: string | null;
  /** そのプランを使う作品のプラットフォーム（重複なし・昇順、サーバーは 0 件でも必ず配列で返す） */
  platformIds: number[];
  /** 月額（0 以上の整数）。**キーが無い = 金額を見られない人への応答**、null = 未設定 */
  fee?: number | null;
  /** 月額の通貨（ISO 4217）。fee と同じく、キーが無い = 見られない */
  currency?: string | null;
  /** プランの説明文（サイト由来 or 手入力）。無ければ null */
  description: string | null;
}

export interface TagCategory {
  id: number;
  name: string;
  autoSplit: boolean;
}

export interface TagCategoryWithCount extends TagCategory {
  tagCount: number;
}

export interface TagSuggestion {
  id: number;
  name: string;
  categoryId: number | null;
  primaryParentTitle: string | null;
  parentIds: number[];
  usageCount: number;
  /**
   * このタグを指す別名の**全件**（0件でも空配列）。
   * 「入力された名前が既存タグか新規か」の判定は title だけでは足りず、
   * 別名で入力された旧名を新規タグ扱いしてしまう。必須にしているのは
   * 候補を組み立てる側の載せ忘れを型で落とすため（optional だと黙って消える）。
   */
  aliases: string[];
  /**
   * 検索語が別名に部分一致してこの候補が出た場合の、**その1件**の別名
   * （UI が「（旧: 太郎）」と補足するため）。`aliases` の全件とは別物で、
   * タイトル一致で出た候補には付かない。
   */
  matchedAlias?: string;
}

export interface TagDetail {
  id: number;
  name: string;
  categoryId: number | null;
  /** タグ画像（data 相対パス）。未設定は null / 未指定 */
  iconPath?: string | null;
  primaryParentId: number | null;
  primaryParentTitle: string | null;
  parentIds: number[];
  /** 全付与数（ゴミ箱の作品を含む）。削除・統合の影響を伝える所で使う */
  usageCount: number;
  /**
   * 一覧基準の作品数（ゴミ箱・バリアントを除く。/tags の作品数と同じ）。マスタの行の件数に使う。
   * GET /tags は必ず返すが、クライアントで組み立てる TagDetail（作成直後など）には無いので任意。無ければ 0 扱い
   */
  contentCount?: number;
  /** usageCount のうちゴミ箱の作品の数（任意の理由は contentCount と同じ。無ければ 0 扱い） */
  trashedCount?: number;
  /** 成人向けのタグか（R18 の作品を見られないユーザーには返らない） */
  adult: boolean;
  /** このタグを指す別名（統合で旧名が自動登録される他、編集ダイアログから手で増やせる） */
  aliases: string[];
}

export interface PageAnnotation {
  page: number;
  score: number | null;
  tags: { id: number; title: string }[];
}

/** 動画モーメント単位の注釈。entryIndex=positionMs で ContentAnnotation に保存。曲単位は entryIndex=null（positionMs: null）。 */
export interface MomentAnnotation {
  fileIndex: number;
  positionMs: number | null;
  score: number | null;
  tags: { id: number; title: string }[];
}

export interface SubscriptionPlan {
  id: number;
  name: string;
  tier: number;
  authorId: number | null;
  archivedAt: string | null;
  /** 月額（0 以上の整数）。**キーが無い = 金額を見られない人への応答**、null = 未設定 */
  fee?: number | null;
  /** 月額の通貨（ISO 4217）。fee と同じく、キーが無い = 見られない */
  currency?: string | null;
}

/** 課金周期。`once` は単発（バックナンバー一括購入・支援上乗せの受け皿） */
export type SubscriptionCycle = 'monthly' | 'yearly' | 'once';

/**
 * サブスクの支払いを表す契約。**金額は作品ではなく契約が持ち、按分しない**。
 * 期間は閉区間 `[startedAt, endedAt]`（`endedAt` は最後に有効な日）で、`endedAt = null` は継続中。
 *
 * `startedAt` / `endedAt` は読み書きとも **`YYYY-MM-DD` のカレンダー日文字列**
 * （サーバは `toISOString().slice(0,10)` で返し、zod は同形式のみ受理する）。
 * ISO instant へ変換すると統計の日境界で課金月が1ヶ月ずれるため、front 側でも変換しない。
 */
export interface SubscriptionContract {
  id: number;
  /** 契約対象。planId / platformId の排他をクライアント側で解かずに済む派生値 */
  targetKind: 'plan' | 'platform';
  targetId: number;
  /** 表示名。プランはサーバー側で「作者名 / プラン名」に組み立て済み */
  targetName: string;
  /** プラン契約。platformId と排他 */
  planId: number | null;
  /** プラットフォーム定額（読み放題サービス等）。planId と排他 */
  platformId: number | null;
  /** 廃止済みプランの契約か。過去契約の編集は許すが選び直しは促したい */
  planArchived: boolean;
  amount: number;
  currency: string;
  /** 記録時点の基準通貨換算額。非 JPY の契約で統計に載せるために要る */
  baseAmount: number | null;
  baseCurrency: string;
  cycle: SubscriptionCycle;
  startedAt: string;
  endedAt: string | null;
  note: string | null;
  /** 'manual' | 'email'（将来のメール取り込み） | 'inbox'（採録の決済履歴から取り込んだ契約） */
  source: string;
  externalRef: string | null;
  /** この契約に結ばれた決済の件数。削除すると決済は未取り込みへ戻る */
  paymentCount: number;
}

/**
 * 契約の作成・更新に送る値。`planId` / `platformId` は**どちらか一方だけ**を入れる
 * （両方 or どちらも無しはサーバが 400。UI 側は select 1つに畳んで構造的に防ぐ）。
 * `cycle='once'` に `endedAt` を付けるのも 400。
 *
 * **PUT は部分更新ではなく全項目の置き換え**。排他・`once` の終了日禁止・期間重複は
 * どれも項目をまたぐ検証で、部分更新にすると既存行とのマージ前提になり矛盾を作れるため。
 * したがって更新時は「今の行の全項目 + 差し替えたい項目」を送ること。
 * 送らなかった任意項目はサーバ側の既定値（`currency='JPY'` / `source='manual'` / null）に
 * 戻るので、編集フォームが扱わない項目も往復させる必要がある。
 */
export interface SubscriptionContractInput {
  planId?: number | null;
  platformId?: number | null;
  amount: number;
  currency?: string;
  baseAmount?: number | null;
  cycle: SubscriptionCycle;
  startedAt: string;
  endedAt?: string | null;
  note?: string | null;
  source?: string;
  externalRef?: string | null;
}

export type { PlatformType, PlatformWithUsage } from './platformTypes';

export type PriceType = 'paid' | 'list';

export interface PriceRecord {
  id: string;
  contentId: number;
  priceType: PriceType;
  price: string | null; // Decimal は文字列で返ってくる
  currency: string;
  baseAmount: string | null;
  baseCurrency: string;
  note: string | null;
  acquiredAt: string;
  expiresAt: string | null;
  subscriptionPlanId: number | null;
}

export interface CreatePriceRecordInput {
  priceType: PriceType;
  price?: number | null;
  currency?: string;
  baseAmount?: number | null;
  note?: string | null;
  acquiredAt?: string;
  expiresAt?: string | null;
  subscriptionPlanId?: number | null;
}

export interface PeopleThumbnail {
  contentId: number;
  contentTypeId: string;
  thumbnailUrl: string | null;
  maturityRatingId: string | null;
}

/** クリエイター一覧ページ用。別名（0 件は空配列）は一覧の絞り込みで名前と並べて当てる */
export interface CreatorOverviewItem extends Pick<CreatorWithUsage, 'aliases'> {
  id: number;
  name: string;
  distinguishingText: string | null;
  iconPath: string | null;
  contentCount: number;
  thumbnails: PeopleThumbnail[];
}

/** パブリッシャー一覧ページ用。読み（nameReading、未設定は null）と別名は一覧の絞り込みで名前と並べて当てる */
export interface PublisherOverviewItem extends Pick<PublisherWithUsage, 'nameReading' | 'aliases'> {
  id: number;
  name: string;
  iconPath: string | null;
  contentCount: number;
  thumbnails: PeopleThumbnail[];
}

/**
 * シリーズ一覧ページ用。Series.title をサーバー側で name に読み替えて返す（people 共通部品との互換）。
 * 別名（0 件は空配列）は一覧の絞り込みで名前と並べて当てる
 */
export interface SeriesOverviewItem extends Pick<SeriesWithUsage, 'aliases'> {
  id: number;
  name: string;
  contentCount: number;
  thumbnails: PeopleThumbnail[];
  /** 1 巻（巻数最小・同値は id 最小のサムネ有り作品）のサムネ URL。無ければ null */
  imageUrl: string | null;
}

export interface CreatorRoleCount {
  roleId: string;
  roleName: string;
  count: number;
}

/**
 * 候補サジェスト1件（作品登録フォームの作家 / パブリッシャー入力のランキング用）。
 *
 * 一覧ページの overview と契約が2点違う:
 *   - **使用件数0件の人も含まれる**（登録直後の人を候補から落とさないため）
 *   - **同名別人が別 id でそれぞれ並ぶ**（`MasterData` の作家名リストは `distinct` 済みで束ねられる）
 *
 * 読み（nameReading）はパブリッシャーのみ載る。クリエイター / シリーズは載せない
 */
export interface EntitySuggestionItem extends Partial<Pick<PublisherWithUsage, 'nameReading'>> {
  id: number;
  name: string;
  /** creator のみ。publisher / series は常に null（同名を見分ける手掛かりを持たないため） */
  distinguishingText: string | null;
  iconPath: string | null;
  /**
   * 候補の見た目に使う画像 URL。
   * creator / publisher は常に null（アイコンは iconPath 側）。
   * series は代表作品のサムネイル URL が入る。
   */
  imageUrl: string | null;
  /** 作品形式を問わない総使用件数 */
  totalCount: number;
  /** contentTypeId → 件数。0 件の形式はキーごと持たない */
  countsByContentType: Record<string, number>;
  /**
   * この候補を指す別名の**全件**（0件でも空配列）。
   * 統合・改名で消えた旧名でも「入力された名前が既存の候補か」を見分けられるようにする。
   * 必須にしているのは候補を組み立てる側の載せ忘れを型で落とすため（`TagSuggestion.aliases`
   * と同じ理由。optional だと黙って消える）。並べ替え時にどの別名で当たったかは
   * クライアント側で計算するため（`RankedSuggestion.matchedAlias`）、ここには持たせない。
   */
  aliases: string[];
}

/** 並び順はサーバーが決めない。入力文字列との一致度と使用件数でクライアント側が並べ替える */
export interface EntitySuggestions {
  creators: EntitySuggestionItem[];
  publishers: EntitySuggestionItem[];
}

/**
 * クリエイター / パブリッシャーに紐づく外部リンク1件。
 * `platform` はサーバー側で手動指定（`resolvedBy: 'manual'`）か
 * ドメイン一致（`'domain'`）で解決した結果。どちらでも解決できなければ両方 null。
 */
export interface EntityLink {
  id: number;
  url: string;
  label: string | null;
  sortOrder: number;
  platform: { id: number; name: string; iconPath: string | null } | null;
  resolvedBy: 'manual' | 'domain' | null;
}

/**
 * クリエイター / パブリッシャーの保存時に送る外部リンク1件。
 *
 * - `links` を**省略すると既存リンクは変更されない**。配列を渡すと**全置換**になる
 * - 並び順は配列順（`sortOrder` はサーバーが振り直すのでクライアントからは送らない）
 * - `platformId` は**手動上書き専用**。null / 未指定ならサーバーが URL のドメインから解決する
 */
export interface EntityLinkInput {
  url: string;
  label?: string | null;
  platformId?: number | null;
}

export interface CreatorProfile {
  id: number;
  name: string;
  distinguishingText: string | null;
  iconPath: string | null;
  /** カバー画像の保存先。無ければ null。URL は `creatorCoverUrl` で組む */
  coverPath: string | null;
  /** 成人向け。null=未設定 / true=あり / false=なし */
  adult: boolean | null;
  totalCount: number;
  roleCounts: CreatorRoleCount[];
  /** 別名（統合で引き継いだ旧名など）。名前順 */
  aliases: string[];
  links: EntityLink[];
}

/** パブリッシャー個別ページ用。クリエイターと共通の項目だけを持つ（役割・カバーは無い） */
export type PublisherProfile = Pick<
  CreatorProfile,
  'id' | 'name' | 'iconPath' | 'totalCount' | 'aliases' | 'links'
>;

/** シリーズ個別ページ用。アイコンの概念が無いため iconPath は持たない */
export interface SeriesProfile {
  id: number;
  name: string;
  totalCount: number;
  imageUrl: string | null;
  finishedCount: number;
  credits: SeriesCredit[];
}

/** シリーズ見出しの作者チップ。サーバーの集計関数と同じ型（写さず import する） */
export type { SeriesCredit };

/** お気に入りの対象種別。people 系コンポーネントの kind と同じ語彙を使う */
export type FavoriteKind = 'creator' | 'publisher' | 'series';

export interface FavoriteEntry {
  id: number;
  /** ISO8601。一覧の「お気に入り順」ソートに使う */
  favoritedAt: string;
}

export type FavoritesResponse = Record<FavoriteKind, FavoriteEntry[]>;

/**
 * マイリスト（作品単位のお気に入り / ブックマーク）のメタ情報。
 * お気に入りは独立テーブルではなく isSystem のリスト1件として表現される。
 */
export interface ContentListMeta {
  id: number;
  name: string;
  /** src/utils/viewIcons.ts のプリセットキー */
  icon: string;
  isShared: boolean;
  /** お気に入り。リネーム・削除・共有ができず常に先頭に並ぶ */
  isSystem: boolean;
  /** 作成者本人か。false なら他ユーザーが共有しているリストで閲覧のみ */
  isOwner: boolean;
  ownerName: string;
  itemCount: number;
}

export interface ContentListItemEntry {
  listId: number;
  contentId: number;
  /** ISO8601。「リスト追加順」ソートと membership の値に使う */
  addedAt: string;
}

/** items は **自分のリストのぶんだけ**返る（他人の共有リストの中身は /contents?list= で引く） */
export interface ContentListsResponse {
  lists: ContentListMeta[];
  items: ContentListItemEntry[];
}

export interface SearchSuggestions {
  // thumbnailUrl は /api/media/<id>/thumbnail 形式（サーバー側で生パスから変換済み）
  contents: { id: number; title: string; thumbnailUrl: string | null; contentTypeId: string }[];
  // matchedAlias: 本名ではなく別名で当たったときだけ付く（UI が「（旧: ○○）」と補足する）
  publishers: { id: number; name: string; iconPath: string | null; matchedAlias?: string }[];
  creators: { id: number; name: string; iconPath: string | null; matchedAlias?: string }[];
  series: { id: number; name: string; matchedAlias?: string }[];
}
