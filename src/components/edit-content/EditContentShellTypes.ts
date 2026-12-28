import type React from 'react';
import type { ReactNode, ComponentProps } from 'react';
import type { MasterData, TagSuggestion, TagCategory, ContentType } from '../../services/api';
import type { ContentDetailFile } from '../../types/ui';
import type { FileSlot } from '../../utils/fileUtils';
import type { ContentDiff } from '../../hooks/useContentDiff';
import type { CreatorEntry, CreatorPerson } from '../../hooks/useCreatorForm';
export type { ContentType, ContentDiff };
import type { ContentCardPreview } from '../common/ContentCardPreview';
import type { PurchaseOwnerKind } from '../../utils/purchaseOwner';
import type { KeepEntry } from '../../contexts/UploadQueueContext';
import type { AfterSave } from '../../hooks/pageBase/useEditPageBase';
import type { BeforeEnqueue } from '../../hooks/addForm/submitContent';

export interface EditShellFormLike {
  content: {
    id: number;
    contentTypeId: string;
    /** 非 null = finalize 済み。作品形式の変更可否の判定に使う */
    path: string | null;
    files: ContentDetailFile[];
    createdAt: string;
    /** 今のサムネイル URL（変更確認の「変更前」） */
    thumbnailUrl?: string | null;
    /** 子の作品。記事の子が編集ページの記事の下書きの初期値になる（無ければ 0 件） */
    childVariants?: { id: number; label: string | null; contentTypeId: string }[];
  };
  masterData: MasterData;
  title: string;
  setTitle: (v: string) => void;
  contentTypeId: string;
  setContentTypeId: (v: string) => void;
  maturityRatingId: string;
  setMaturityRatingId: (v: string) => void;
  platformId: number | '';
  setPlatformId: (v: number | '') => void;
  releaseDate: string;
  setReleaseDate: (v: string) => void;
  externalId: string;
  setExternalId: (v: string) => void;
  url: string;
  setUrl: (v: string) => void;
  description: string;
  setDescription: (v: string) => void;
  score: number | null;
  setScore: (v: number | null) => void;
  error: string | null;
  setError: (msg: string | null) => void;
  isSubmitting: boolean;
  formErrors: Record<string, string>;
  setFormErrors: (
    updater: Record<string, string> | ((prev: Record<string, string>) => Record<string, string>)
  ) => void;
  modifiedFields: Set<string>;
  resetField: (field: string) => void;
  creatorsModified: boolean;
  tagsModified: boolean;
  resetCreatorsToInitial: () => void;
  resetTagsToInitial: () => void;
  creators: CreatorEntry[];
  newCreatorName: string;
  setNewCreatorName: (v: string) => void;
  newCreatorRole: string;
  setNewCreatorRole: (v: string) => void;
  addCreatorByName: (name: string) => void;
  addCreatorPerson: (person: CreatorPerson) => void;
  removeCreator: (index: number) => void;
  tags: { id: number | null; name: string; primaryParentTitle?: string | null }[];
  tagInput: string;
  setTagInput: (v: string) => void;
  tagSuggestions: TagSuggestion[];
  selectedTagCategoryId: number | null | undefined;
  setSelectedTagCategoryId: (v: number | null | undefined) => void;
  handleTagKeyDown: (e: React.KeyboardEvent) => void;
  handleTagSuggestionClick: (tag: TagSuggestion) => void;
  removeTag: (index: number) => void;
  allTags: TagSuggestion[];
  tagCategories: TagCategory[];
  // ↓ 採録の取り込み（metadataImportBridge）の反映先。実フォームは creatorForm / tagForm を展開して
  //   持つが、既存テストのモックを壊さないよう任意にしてある
  setCreators?: (v: CreatorEntry[]) => void;
  setTags?: (v: { id: number | null; name: string; primaryParentTitle?: string | null }[]) => void;
  newTagDialog?: { open: boolean; name: string } | null;
  openNewTagDialog?: (name: string) => void;
  closeNewTagDialog?: () => void;
  handleNewTagConfirm?: (
    name: string,
    categoryId: number | null,
    parentIds: number[]
  ) => Promise<void>;
  /** purchase のみ。出版社は select（名前と id を対で入れる）を優先する */
  publisherName?: string;
  publisherId?: number | null;
  setPublisherName?: (v: string) => void;
  selectPublisher?: (p: { id: number; name: string }) => void;
  /** subscription / socialMedia のみ */
  authorName?: string;
  setAuthorName?: (v: string) => void;
  selectAuthor?: (p: { id: number; name: string }) => void;
  /** purchase のみ。購入の作者（authorName とは別） */
  purchaseOwnerKind?: PurchaseOwnerKind;
  purchaseAuthorName?: string;
  purchaseAuthorId?: number | null;
  setPurchaseAuthorName?: (v: string) => void;
  selectPurchaseAuthor?: (p: { id: number; name: string }) => void;
  seriesName?: string;
  setSeriesName?: (v: string) => void;
  volNumber?: string;
  setVolNumber?: (v: string) => void;
}

export type EditFormShim = EditShellFormLike & {
  variantErrors: Set<string>;
  clearVariantError: () => void;
};

export interface EditShellSlotsLike {
  existingSlots: {
    id: string;
    contentId?: number | null;
    kind: string;
    /** 名前未設定のときの variantN の N（記事の子も数えた家族内の番号） */
    variantNumber?: number;
    label?: string | null;
    contentTypeId?: string | null;
    maturityRatingId?: string | null;
    creators?: unknown[] | null;
    tags?: unknown[] | null;
    markedForDeletion?: boolean;
    files?: ContentDetailFile[];
    thumbnailPreview?: string;
    thumbnailEntryName?: string;
  }[];
  newVariantSlots: { id: string; label?: string }[];
  /** スロットに出さない記事の子の数。新規バリアントの自動番号がこの分を飛ばさない */
  hiddenVariantCount?: number;
  /** これから足すファイル（保存前の参照の挿入元）。実フックは常に持つ */
  allNewFileSlots?: FileSlot[];
  deletedVariantIds: number[];
  selectedVariantFileSlot: {
    id: string;
    contentId?: number | null;
    label: string;
    contentTypeId: string;
    maturityRatingId?: string;
    score?: number | null;
    creators?: Array<{ id: number | null; name: string; roleId: string }>;
    tags?: Array<{ id: number | null; name: string; primaryParentTitle?: string | null }>;
    thumbnailPreview?: string;
  } | null;
  initialVariantFileSlot: unknown;
  selectedSlotId: string;
  setSelectedSlotId: (id: string) => void;
  updateExistingVariantSlot: (
    id: string,
    changes: Partial<{
      contentTypeId?: string;
      maturityRatingId?: string;
      creators?: { id: number | null; name: string; roleId: string }[];
      tags?: { id: number | null; name: string; primaryParentTitle?: string | null }[];
    }>
  ) => void;
  updateNewVariantSlot: (
    id: string,
    changes: Partial<{
      contentTypeId: string;
      maturityRatingId: string;
      creators: { id: number | null; name: string; roleId: string }[];
      tags: { id: number | null; name: string; primaryParentTitle?: string | null }[];
    }>
  ) => void;
  /** 保存済みバリアントを削除予約にする（タブ行の ×） */
  markForDeletion: (contentId: number) => void;
  /** 削除予約を取り消す（タブ行の「削除を取り消す」） */
  restoreVariant: (contentId: number) => void;
  addNewVariantSlot: () => void;
  removeNewVariantSlot: (id: string) => void;
  updateExistingSlotLabel: (id: string, label: string) => void;
  updateNewVariantLabel: (id: string, label: string) => void;
  isSlotLabelModified: (id: string) => boolean;
  resetExistingSlotLabel: (id: string) => void;
  hasFileChanges: boolean;
  hasSlotLabelChanges: boolean;
  hasVariantMetaChanges: boolean;
  /** slot_0 の既存ファイル削除インデックス（keep マニフェスト構築に使用） */
  deletedExistingFilesPerSlot?: Record<string, Set<number>>;
  /** slot_0 の既存アーカイブエントリ削除セット（keep マニフェスト構築に使用） */
  deletedEntriesPerSlot?: Record<string, Map<number, Set<string>>>;
  /** スロット別の新規追加ファイル（バリアント in-place リビルド判定に使用） */
  newFilesPerSlot?: Record<string, File[]>;
  setVariantThumbnail?: (id: string, file: File, preview: string, entryName?: string) => void;
  setVariantThumbnailFromPage?: (
    id: string,
    page: number,
    preview: string,
    entryName?: string
  ) => void;
  setVariantThumbnailFromFrame?: (
    id: string,
    fileIndex: number,
    ms: number,
    preview: string
  ) => void;
  clearVariantThumbnail?: (id: string) => void;
  resetVariantThumbnail?: (id: string) => void;
  setNewVariantThumbnail?: (id: string, file: File, preview: string, entryName?: string) => void;
  clearNewVariantThumbnail?: (id: string) => void;
  resetNewVariantThumbnail?: (id: string) => void;
  /** 選択中バリアントの有効ファイルから算出した互換作品形式（VariantForm へ渡す） */
  selectedVariantCompatibleContentTypes?: { id: string; name: string }[];
}

export interface EditShellPageLike {
  thumbnailPreview: string;
  setThumbnail: (file: File, preview: string) => void;
  setThumbnailFromPage: (page: number, preview: string, entryName?: string) => void;
  setThumbnailFromFrame: (fileIndex: number, ms: number, preview: string) => void;
  clearThumbnail: () => void;
  thumbnailModified: boolean;
  resetThumbnail: () => void;
  thumbnailEntryName?: string;
  isConfirmOpen: boolean;
  setIsConfirmOpen: (v: boolean) => void;
  handleOpenConfirm: (onScroll: () => void) => void;
  handleConfirmed: (
    slot0Keep?: KeepEntry[] | null,
    variantKeepBySlotId?: Record<string, KeepEntry[]>
  ) => void;
  /** 保存後の副作用（採録の attach → 記事）の登録口。useEditPageBase が一回きりで実行する */
  setAfterSave?: (fn: AfterSave | null) => void;
  /** 作品の PUT の後・enqueue の前に走らせる処理（記事の保存）の登録口。Shell が 1 度だけ登録する */
  setBeforeEnqueue?: (fn: BeforeEnqueue | null) => void;
}

export interface EditContentShellProps {
  form: EditShellFormLike;
  slots: EditShellSlotsLike;
  page: EditShellPageLike;
  diff: ContentDiff;
  previewProps: Omit<
    ComponentProps<typeof ContentCardPreview>,
    'onSetThumbnail' | 'onClearThumbnail' | 'thumbnailModified' | 'onResetThumbnail'
  >;
  scrollToFirstError: (formErrors: Record<string, string>) => void;
  compatibleContentTypes: ContentType[];
  platformTypeFilter: 'purchase' | 'subscription' | 'social_media';
  onCancel: () => void;
  extraSectionSlot: (args: {
    fc: unknown;
    masterData: MasterData;
    modifiedFields: Set<string>;
    onResetField: (field: string) => void;
  }) => ReactNode;
}
