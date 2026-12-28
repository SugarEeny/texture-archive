// ============================================
// Content Detail Types
// ============================================
// 作品詳細（GET /api/contents/:id）とビューアーが使う型。
// content.ts の土台型に依存する（逆向きの参照は作らない）。

import type { Creator, Tag, VariantGroupMember } from './content';
import type { ContentRelationDto, NextWorkDto } from './contentRelation';
import type { UploadPhase } from '../../server/helpers/uploadTasks/busyContents';

export interface ArchiveEntry {
  name: string;
  size: number; // バイト単位（uncompressedSize）
}

export interface ContentDetailFile {
  fileIndex: number;
  fileName: string | null;
  /** 採録から取り込んだ元の名前（音声・動画・その他）。表示とダウンロード名だけに使う。鍵は fileName */
  originalName?: string | null;
  length: number | null; // ミリ秒（動画/音声）またはページ数（manga/CG）
  fileSize: number | null; // 実際のファイルバイト数
  archiveEntries?: ArchiveEntry[];
  // 音声の埋め込みタグ。表示は utils/audioTrackLabel 経由（他の種別では null）
  trackTitle?: string | null;
  trackArtist?: string | null;
  albumName?: string | null;
  trackNo?: number | null;
}

export interface ContentDetailProgress {
  fileIndex: number;
  position: number;
  isFinished: boolean;
}

export interface ContentDetailBookmark {
  id: number;
  fileIndex: number;
  positionStart: number;
  positionEnd: number | null;
  /** 'file' = 曲（ファイル）単体のしおり（時刻なし）。省略は 'position' 扱い */
  kind?: 'position' | 'file';
  comment: string | null;
  filePath?: string | null; // コンテナ識別（例: 1.cbz, page.png）
  fileName?: string | null; // cbz 内エントリ名（image/pdf は null）
  createdAt: string; // ISO 8601
}

export interface ContentDetailVariant {
  id: number;
  title: string;
  label: string | null;
  score: number | null;
  contentType: string; // contentType.name
  contentTypeId: string;
  maturityRatingId: string;
  thumbnailUrl: string | null;
  creators: Array<{ id: number; name: string; roleId: string }>;
  tags: Array<{
    id: number;
    name: string;
    primaryParentTitle: string | null;
    iconPath?: string | null;
  }>;
  files: ContentDetailFile[];
}

export interface ContentDetailPriceRecord {
  id: string;
  priceType: 'paid' | 'list';
  price: string | null; // Decimal は文字列
  currency: string;
  baseAmount: string | null;
  baseCurrency: string;
  note: string | null;
  acquiredAt: string; // ISO 8601
  /** false なら acquiredAt は暦の日付（UTC 0 時）で、時刻不明。表示は日付だけ */
  acquiredTimeKnown: boolean;
  expiresAt: string | null;
  subscriptionPlanName: string | null;
  /**
   * この記録が採録の購入から取り込まれたものなら、その採録（1 対 1）。手入力なら null。
   *
   * 削除の確認で「採録の『取り込み済み』の印が外れる」ことを言うために要る
   * （`CollectedMetadata.priceRecordId` は `onDelete: SetNull` なので、消すと自動で外れる）。
   * 題名はサーバ側で `title ?? externalId` まで解決して必ず文字列で返す
   * （採録の payload（巨大 JSON）を詳細 API の経路へ持ち込まないため）。
   */
  collected?: { id: number; title: string } | null;
}

export interface ContentDetailRelatedItem {
  id: number;
  title: string;
  thumbnailUrl: string | null;
  contentTypeId: string;
}

/**
 * 同じシリーズの兄弟作品。関連作品に巻数と閲覧者の進捗を足したもの。
 *
 * 関連作品（ContentDetailRelatedItem）だけでは巻数も進捗も無いので、別型にしてある。
 * progressPercent は「確定できない = 0%」に潰してある（サーバ側で `?? 0`）。棚の全巻で
 * バーの位置が揃っていないと、どこまで読んだかを横に流し読みできないため。
 */
export interface ContentDetailSeriesItem extends ContentDetailRelatedItem {
  /** Float。1.5 巻がありうるので整数へ丸めない */
  volNumber: number | null;
  progressPercent: number;
  isCompleted: boolean;
}

// 読了オーバーレイの関連作品リスト
export type CompletionListRelation = 'variants' | 'series' | 'creator' | 'publisher';

export interface CompletionListConfig {
  id: string;
  name: string;
  relation: CompletionListRelation;
  enabled: boolean;
  hideIfEmpty: boolean;
  showWhen: ('purchase' | 'subscription' | 'social_media')[];
  limit: number;
}

export interface CompletionListItem {
  id: number;
  title: string;
  thumbnailUrl: string | null;
  contentTypeId: string;
  volNumber: number | null;
}

export interface CompletionListResolved {
  id: string;
  name: string;
  relation: CompletionListRelation;
  items: CompletionListItem[];
}

export interface ContentDetail {
  id: number;
  title: string;
  score: number | null;
  releaseDate: string | null; // ISO 8601（暦の日付を UTC 0 時に置いた値）
  /** 世に出た瞬間（UTC の ISO）。null なら時刻不明 */
  releasedAt: string | null;
  path: string | null;
  label: string | null;
  /** 紹介文（Markdown）。未設定なら null。手書きモックを壊さないよう optional（サーバーは常に返す） */
  description?: string | null;
  /** プラットフォーム固有の作品ID（例: AB123456）。表示のみで、突き合わせ処理は未実装 */
  externalId: string | null;
  /** 商品ページ URL。自由入力なので形式は検証していない */
  url: string | null;
  thumbnailUrl: string | null;
  accessedAt: string | null; // ISO 8601
  createdAt: string; // ISO 8601
  updatedAt: string; // ISO 8601

  // 分類
  contentTypeId: string;
  contentTypeName: string;
  maturityRatingId: string;
  maturityRatingLabel: string;
  platformName: string;
  platformType: 'purchase' | 'subscription' | 'social_media' | 'other';

  // 巻数
  volNumber: number | null;

  // 買い切り情報
  publisherName: string;
  publisherId: number | null;
  /** 作者（個人）から買った作品の作者。サークルとは排他（片方が空 / null）。authorName / authorId はサブスクの作者 */
  purchaseAuthorName?: string;
  purchaseAuthorId?: number | null;
  seriesTitle: string;
  seriesId: number | null;

  // サブスクリプション情報（購入の作者は上の purchaseAuthor*）
  authorName: string;
  /** 編集画面が名前解決に頼らず同名別人を避けるために使う（未設定なら null） */
  authorId: number | null;
  subscriptionPlanName: string;

  // ソーシャルメディア情報
  socialMediaAuthorName: string | null;
  /** 編集画面が名前解決に頼らず同名別人を避けるために使う（未設定なら null） */
  socialMediaAuthorId: number | null;

  // リレーション
  creatorList: Creator[];
  tags: (Tag & { category: string | null })[];
  files: ContentDetailFile[];
  progress: ContentDetailProgress[];
  bookmarks: ContentDetailBookmark[];
  priceRecords: ContentDetailPriceRecord[];
  childVariants: ContentDetailVariant[];
  /** platformType は子の編集導線が本体の編集ルートを選ぶのに使う（手書きモックを壊さないよう optional。サーバーは常に返す） */
  parentContent: {
    id: number;
    title: string;
    platformType?: 'purchase' | 'subscription' | 'social_media' | 'other';
  } | null;
  /**
   * ファイル実体の貸し元。重複整理で実体を片方に寄せた場合に入る。
   * 入っている作品は自分のファイルを持たないので、閲覧はこちらへ向ける。
   * 古いクライアント／モックとの互換のため optional にしてある。
   */
  fileSource?: { id: number; title: string } | null;

  // 計算値
  progressPercent: number | null;
  isCompleted: boolean;
  totalPages: number; // 0 = 非ビューア対応 or 未確定

  /**
   * 作品の綴じ方向。設定画面のポリシーが 'content' のとき、開いた時の表示方向を
   * ここから決める（未設定なら cbz 同梱の ComicInfo → ユーザーの既定方向の順で降りる）。
   * 古いクライアント／モックとの互換のため optional にしてある（fileSource と同じ理由）。
   */
  readingDirection?: 'rtl' | 'ltr' | null;

  // 同一シリーズ関連作品
  relatedSeries: ContentDetailSeriesItem[];

  /** 手で結んだ関連付け（本体の値。視聴制限で見えない相手は含まれない） */
  relations: ContentRelationDto[];
  /** 「続き」。手で結んだ続き、無ければ同じシリーズの次の巻 */
  nextWork: NextWorkDto | null;

  // バリアントグループ（本体+全バリアント。空配列=バリアント無し）
  variantGroup: VariantGroupMember[];

  /** アップロード中・finalize 中の段階（ファイルを読む API はサーバーが 409 で止める）。処理中でなければ null */
  uploadState: UploadPhase | null;
}
