// 作品モデルの土台。一覧カード・ビューアー・詳細のいずれからも参照される最下層の型。
// このファイルは他の型ファイルへ依存しない（依存の向きは content → contentDetail の一方向）。

export interface Creator {
  id: number;
  name: string;
  roleId: string; // 役職ID (例: "music", "illust")
  roleName: string; // 役職名 (例: "音楽", "イラスト") - 表示用
}

export interface Tag {
  id: number;
  name: string;
  primaryParentTitle?: string | null;
  /** タグ画像（data 相対パス）。作品詳細の API だけが載せる。未設定は null / 未指定 */
  iconPath?: string | null;
}

export interface VariantGroupMember {
  id: number;
  title: string;
  label: string | null;
  contentTypeId: string;
  thumbnailUrl: string | null;
  isMain: boolean;
  /** 作品詳細の API だけが載せる（カード用の一覧は引かないので optional） */
  totalPages?: number;
  /** 同上。参照の解決が範囲とファイル名を確かめるために使う */
  files?: { fileIndex: number; fileName: string | null; originalName?: string | null }[];
}

/**
 * 一覧カードのバリアント切替UI用。VariantGroupMember に進捗/ファイル情報を追加したもの。
 * ビューアーの ContentDetail.variantGroup（buildVariantGroup 由来）は進捗を持たないため、
 * 共通の VariantGroupMember は素のままにし、カード専用にこちらを拡張する。
 */
export interface CardVariantMember extends VariantGroupMember {
  progressPercent: number | null;
  positionPercent: number | null;
  isCompleted: boolean;
  lastReadPosition: number | null;
  lastReadFileIndex: number | null;
  currentFileLength: number | null;
  fileCount: number;
  /** 複数ファイル動画と音声に供給。カードの TrackList 表示に使用 */
  files: {
    fileIndex: number;
    fileName: string | null;
    /** 採録から取り込んだ元の名前。表示は utils/fileDisplayName 経由（鍵は fileName のまま） */
    originalName?: string | null;
    length: number | null;
    position: number | null;
    isFinished: boolean;
    /** 音声の埋め込みタグ。表示は utils/audioTrackLabel 経由 */
    trackTitle?: string | null;
    trackArtist?: string | null;
  }[];
}

interface ContentBase {
  id: number;
  title: string;
  creatorList: Creator[];
  tags: Tag[];
  price: number | null;
  currency?: string;
  platformId?: number | null;
  platformName: string;
  rating: number | null;
  progressPercent: number | null;
  isCompleted: boolean;
  /** 自分が本体またはバリアントのどれかに進捗行を持つか（新着バッジの非表示判定用） */
  hasOwnProgress: boolean;
  lastReadPosition: number | null;
  lastReadFileIndex: number | null;
  currentFileLength: number | null;
  fileCount: number;
  positionPercent: number | null;
  /** 複数ファイル動画と音声（audio/voice は単一でも）に供給。カードの TrackList 表示・キュー追加に使用 */
  files?: {
    fileIndex: number;
    fileName: string | null;
    /** 採録から取り込んだ元の名前。表示は utils/fileDisplayName 経由（鍵は fileName のまま） */
    originalName?: string | null;
    length: number | null;
    position?: number | null;
    isFinished?: boolean;
    /** 音声の埋め込みタグ。表示は utils/audioTrackLabel 経由（他の種別では null） */
    trackTitle?: string | null;
    trackArtist?: string | null;
  }[];
  maturity: string; // MaturityRating ID
  type: string; // ContentType ID
  thumbnailUrl?: string | null;
  /** バリアント切替UI用（本体+バリアント）。空 or undefined ならバリアント無し */
  variantGroup?: CardVariantMember[];
  releaseDate?: string | null; // ISO 8601
  accessedAt?: string | null; // ISO 8601
  createdAt: string; // ISO 8601
  updatedAt: string; // ISO 8601
  /** ソフト削除日時。ゴミ箱一覧でのみ値が入る（通常一覧は常に null） */
  deletedAt?: string | null; // ISO 8601
}

export interface PurchaseContent extends ContentBase {
  platformType: 'purchase';
  publisherId?: number | null;
  publisherName: string;
  /** 作者（個人）から買った作品の作者名。サークルとは排他で、サークルから買った作品は空 */
  purchaseAuthorName?: string;
  seriesName?: string;
  purchaseDate: string | null; // ISO 8601
  isPurchased?: boolean;
}

export interface SubscriptionContent extends ContentBase {
  platformType: 'subscription';
  subscriptionAuthorName: string;
  subscriptionTier?: string;
  isSubscription?: boolean;
  seriesName?: string;
}

export interface SocialMediaContent extends ContentBase {
  platformType: 'social_media';
  socialMediaAuthorName: string;
  seriesName?: string;
}

export type Content = PurchaseContent | SubscriptionContent | SocialMediaContent;
