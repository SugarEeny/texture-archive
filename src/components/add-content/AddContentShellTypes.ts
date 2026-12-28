import type { ComponentProps, ReactNode } from 'react';
import type { FileSlot } from '../../utils/fileUtils';
import type { useFileSlots } from '../../hooks/useFileSlots';
import type {
  MasterData,
  TagSuggestion,
  TagCategory,
  CreatePriceRecordInput,
  PlatformType
} from '../../services/api';
import type { ContentCardPreview } from '../common/ContentCardPreview';
import type { PricePreset } from '../../utils/pricePreset';
import type { PurchaseOwnerKind } from '../../utils/purchaseOwner';
import type { AfterCreate } from '../../hooks/pageBase/useAddPageBase';
import type { BeforeEnqueue } from '../../hooks/addForm/submitContent';
import type { RelationDraftsApi } from '../../hooks/relations/useRelationDrafts';

export interface AddShellFormLike {
  error: string | null;
  /** エラー帯に添える操作（画像以外入りの zip を「その他ファイル」へ切り替える等） */
  errorAction?: { label: string; onClick: () => void };
  setError: (msg: string | null) => void;
  isSubmitting: boolean;
  formErrors: Record<string, string>;
  title: string;
  score: number | null;
  contentTypeId: string;
  maturityRatingId: string;
  platformId: number | '';
  releaseDate: string;
  externalId: string;
  setExternalId: (v: string) => void;
  url: string;
  setUrl: (v: string) => void;
  description: string;
  setDescription: (v: string) => void;
  newTagDialog: { open: boolean; name: string } | null;
  openNewTagDialog: (name: string) => void;
  closeNewTagDialog: () => void;
  handleNewTagConfirm: (
    name: string,
    categoryId: number | null,
    parentIds: number[]
  ) => Promise<void>;
  allTags: TagSuggestion[];
  tagCategories: TagCategory[];
  variantErrors: Set<string>;
  clearVariantError: (id: string) => void;
  creators: { id: number | null; name: string; roleId: string }[];
  tags: { id: number | null; name: string; primaryParentTitle?: string | null }[];
  masterData: MasterData | null;
  /** 関連付けの下書き。未保存の判定と持ち越しに含める */
  relations?: RelationDraftsApi;
  // ↓ メタデータ取り込みの反映先。プラットフォーム固有のものは任意
  setTitle: (v: string) => void;
  setReleaseDate: (v: string) => void;
  setCreators: (v: { id: number | null; name: string; roleId: string }[]) => void;
  setTags: (v: { id: number | null; name: string; primaryParentTitle?: string | null }[]) => void;
  publisherName?: string;
  publisherId?: number | null;
  setPublisherName?: (v: string) => void;
  authorName?: string;
  authorId?: number | null;
  setAuthorName?: (v: string) => void;
  /** purchase のみ。購入の作者（authorName とは別。取り込みが定期購読の作者と取り違えないため） */
  purchaseOwnerKind?: PurchaseOwnerKind;
  purchaseAuthorName?: string;
  purchaseAuthorId?: number | null;
  setPurchaseAuthorName?: (v: string) => void;
  selectPurchaseAuthor?: (p: { id: number; name: string }) => void;
  seriesName?: string;
  setSeriesName?: (v: string) => void;
  volNumber?: string;
  setVolNumber?: (v: string) => void;
  // ↓ タイトル類似による引き継ぎの反映先。出版社 / 作者は **select（名前と id を対で入れる）**
  //   を要求する。名前だけの setter は id を捨てて同名別人へ化けるため
  setContentTypeId: (v: string) => void;
  setMaturityRatingId: (v: string) => void;
  setPlatformId: (v: number | '') => void;
  selectPublisher?: (p: { id: number; name: string }) => void;
  selectAuthor?: (p: { id: number; name: string }) => void;
  /** 採録の金額の反映先。金額欄を持つ購入ページだけ（有無で「定価を取り込めるか」を決める） */
  setPricePreset?: (preset: PricePreset) => void;
  /** 採録のプランの反映先。定期購読の追加ページだけ（有無で「プランの候補を出すか」を決める） */
  setPlanName?: (v: string) => void;
  /** 採録の記事本文を取り込んだ間だけ true にして、本体スロットのファイル必須を外す */
  setAllowEmptyMain?: (v: boolean) => void;
  /** 書き換えた購入価格で採録の購入も直して引き取らせるか。保存後の副作用が読む */
  correctPurchase?: boolean;
}

export interface AddShellPageLike {
  selectedSlot: FileSlot;
  isConfirmOpen: boolean;
  setIsConfirmOpen: (v: boolean) => void;
  handleOpenConfirm: (onScroll: () => void) => void;
  handleConfirmed: () => void;
  successMessage: string | null;
  setSuccessMessage: (msg: string | null) => void;
  /** 保存に成功した回数。変わると作者 / サークル / シリーズの候補を取り直す */
  savedCount?: number;
  handleClearFiles: (slotId: string) => void;
  priceInputs?: CreatePriceRecordInput[];
  /** 保存後の副作用（採録の attach → 記事）の登録口。useAddPageBase が一回きりで実行する */
  setAfterCreate?: (fn: AfterCreate | null) => void;
  /** 作品の作成後・enqueue の前に走らせる処理（記事の保存）の登録口。Shell が 1 度だけ登録する */
  setBeforeEnqueue?: (fn: BeforeEnqueue | null) => void;
}

export interface AddShellHandlersLike {
  activePreviewUrl: string;
  handleSetThumbnailFromCard: (file: File, preview: string) => void;
  handleClearSlot: (slotId: string) => void;
  handleClearThumbnail: () => void;
  handlePreviewFile: (file: File, previewUrl: string) => void;
  handleRemoveFile: (slotId: string, fileIndex: number) => void;
}

export interface AddContentShellProps {
  form: AddShellFormLike;
  files: ReturnType<typeof useFileSlots>;
  page: AddShellPageLike;
  handlers: AddShellHandlersLike;
  previewProps: Omit<
    ComponentProps<typeof ContentCardPreview>,
    | 'onSetThumbnail'
    | 'onClearThumbnail'
    | 'thumbnailPreview'
    | 'thumbnailModified'
    | 'onResetThumbnail'
  >;
  extraDirty?: boolean;
  errorFieldOrder: string[];
  errorFieldIds: Record<string, string>;
  /** 追加先のプラットフォーム種別。form の形からは推せないので各ページが明示的に渡す */
  platformKind: PlatformType;
  /** 今このページが許している作品形式。引き継ぎで非互換な形式を入れないための照合表 */
  compatibleContentTypes: { id: string; name: string }[];
  mainFormSlot: (args: {
    /** タイトル欄の下に差し込む引き継ぎ候補。Main*Form → BasicInfoSection へ渡す */
    carryoverSlot: ReactNode;
  }) => ReactNode;
}
