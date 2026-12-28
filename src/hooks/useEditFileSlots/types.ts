import type { ContentDetailFile, ContentDetailVariant } from '../../types/ui';
import type { MasterData } from '../../services/api';

export interface ExistingEditSlot {
  kind: 'existing-main' | 'existing-variant';
  id: string;
  contentId?: number;
  /**
   * 名前未設定のときの `variantN` の N。家族の全バリアントを id 順に数えた番号で、
   * 記事の子（スロットに出さない）も数えに入る。resolveVariantMembers と同じ数え方
   */
  variantNumber?: number;
  label: string | null;
  files: ContentDetailFile[];
  markedForDeletion: boolean;
  // バリアント専用メタデータ
  contentTypeId?: string;
  maturityRatingId?: string;
  score?: number | null;
  creators?: Array<{ id: number | null; name: string; roleId: string }>;
  tags?: Array<{ id: number | null; name: string; primaryParentTitle?: string | null }>;
  // サムネイル状態（バリアント）
  thumbnailPreview?: string; // 初期値 = DB の thumbnailUrl; 変更後 = 新プレビュー
  thumbnailFile?: File | null; // undefined=未変更 / File=新設定 / null=クリア
  thumbnailEntryName?: string; // ページクリックで選択したエントリ名（チェックマーク表示用）
  thumbnailPageRef?: number; // ページ参照系: 保存時 POST /thumbnail/from-page {page} で512px化
  thumbnailFrameRef?: { fileIndex: number; ms: number }; // 動画フレーム参照系: 保存時 POST /thumbnail/from-frame
}

export interface NewEditVariantSlot {
  id: string; // 'new-variant-<uuid>'
  label: string;
  files: File[];
  contentTypeId: string;
  maturityRatingId: string;
  score: number | null;
  creators: Array<{ id: number | null; name: string; roleId: string }>;
  tags: Array<{ id: number | null; name: string; primaryParentTitle?: string | null }>;
  // サムネイル状態（Add フローの FileSlot と同等）
  thumbnailFile?: File | null; // undefined=未設定 / File=設定済み / null=クリア
  thumbnailPreview?: string; // カードプレビュー用 URL
  thumbnailEntryName?: string; // アーカイブエントリ選択時のエントリ名
  isThumbnailManual?: boolean; // 手動選択フラグ（自動上書き抑止）
}

export interface ContentSlotInput {
  label: string | null | undefined;
  files: ContentDetailFile[];
  childVariants: ContentDetailVariant[];
}

export interface UseEditFileSlotsOptions {
  contentTypeId?: string;
  setError?: (error: string | null) => void;
  /** ドロップ検証・互換形式算出に使用するマスタデータ */
  masterData?: MasterData;
}
