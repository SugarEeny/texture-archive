// 取り込みダイアログとフォームのあいだの読み書き口。純関数。
//
// 3ページ（購入 / 定期購読 / SNS）の差は「代表者をどの欄へ入れるか」だけなので、
// primaryEntityFieldOf の1分岐に閉じる。

import type { FileSlot } from '../../utils/fileUtils';
import type { TagSuggestion } from '../../services/api';
import type {
  MetadataPatch,
  MetadataSelectionCreator,
  MetadataSelectionTag
} from '../../utils/fileMetadata/applyMetadataImport';
import type { CurrentFormValues } from '../../utils/fileMetadata/buildInitialSelection';
import {
  formValueOf,
  mergeReleaseDateTime,
  splitReleaseFormValue
} from '../../utils/releaseDateTime';
import type { PurchaseOwnerKind } from '../../utils/purchaseOwner';
import { pickPrimaryAuthorName } from '../../utils/fileMetadata/applyMetadataImport';

/** フォーム側から必要な読み書き口だけを受け取る（3ページ共通の最小契約） */
export interface MetadataImportFormBridge {
  title: string;
  setTitle: (v: string) => void;
  releaseDate: string;
  setReleaseDate: (v: string) => void;
  /** 前段のラジオの既定値。役割の導出にも使う */
  contentTypeId: string;
  setContentTypeId: (v: string) => void;
  creators: MetadataSelectionCreator[];
  setCreators: (v: MetadataSelectionCreator[]) => void;
  tags: MetadataSelectionTag[];
  setTags: (v: MetadataSelectionTag[]) => void;
  allTags: TagSuggestion[];
  openNewTagDialog: (name: string) => void;
  /** purchase のみ */
  publisherName?: string;
  /** 候補から確定しているサークルの id（名前を手で打つと null に戻る） */
  publisherId?: number | null;
  setPublisherName?: (v: string) => void;
  selectPublisher?: (p: { id: number; name: string }) => void;
  /** purchase のみ。いま選んでいる持ち主の種類（省略はサークル）。購入の作者は authorName と別名 */
  purchaseOwnerKind?: PurchaseOwnerKind;
  purchaseAuthorName?: string;
  purchaseAuthorId?: number | null;
  setPurchaseAuthorName?: (v: string) => void;
  selectPurchaseAuthor?: (p: { id: number; name: string }) => void;
  /** subscription / socialMedia のみ。必須項目なので取り込んだ作者で埋める */
  authorName?: string;
  /** 候補から確定している作者の id（名前を手で打つと null に戻る） */
  authorId?: number | null;
  setAuthorName?: (v: string) => void;
  selectAuthor?: (p: { id: number; name: string }) => void;
  seriesName?: string;
  setSeriesName?: (v: string) => void;
  volNumber?: string;
  setVolNumber?: (v: string) => void;
  // ---- 採録レーンの反映先（持たないページでは省略。省略した setter は呼ばない）----
  platformId?: number | '';
  setPlatformId?: (v: number | '') => void;
  externalId?: string;
  setExternalId?: (v: string) => void;
  url?: string;
  setUrl?: (v: string) => void;
  /** 紹介文の欄（基本情報）。説明文の取り込み先 */
  setDescription?: (v: string) => void;
  /** 定期購読の追加ページだけ。プラン名を入れる（planId はフォームが名前一致で付ける） */
  setPlanName?: (v: string) => void;
  /** 定価（PriceRecord list）。購入の追加ページだけ */
  setListPrice?: (price: { price: number; currency: string }) => void;
  hasThumbnail?: boolean;
  hasDescription?: boolean;
  /** この採録から作った記事が既にあるか（編集ページの補完のみ。追加ページは省略） */
  hasCollectedArticle?: boolean | null;
  /** 既に priceType='list' の PriceRecord があるか（編集ページの補完のみ意味を持つ） */
  hasListPrice?: boolean;
  /** レーティングの欄。持たないページ（アップロード済みで変更不可 等）では省略 */
  maturityRatingId?: string;
  setMaturityRatingId?: (v: string) => void;
}

export interface PrimaryEntityField {
  /** EntityAutocompleteInput の候補母集団を決める */
  kind: 'publisher' | 'creator';
  label: string;
  current: string;
  /** 手入力。id は捨てる */
  setName: (v: string) => void;
  /** 候補から選択。id ごと確定させる（名前だけ渡すと同名別人に化ける） */
  select: (p: { id: number; name: string }) => void;
}

/** 代表者の反映先。購入は「サークル / 作者」、定期購読・SNS は「作者」 */
export function primaryEntityFieldOf(form: MetadataImportFormBridge): PrimaryEntityField {
  if (form.setPublisherName && form.purchaseOwnerKind === 'author') {
    return {
      kind: 'creator',
      label: '作者',
      current: form.purchaseAuthorName ?? '',
      setName: (v) => form.setPurchaseAuthorName?.(v),
      select: (p) =>
        form.selectPurchaseAuthor
          ? form.selectPurchaseAuthor(p)
          : form.setPurchaseAuthorName?.(p.name)
    };
  }
  if (form.setPublisherName) {
    return {
      kind: 'publisher',
      label: 'パブリッシャー',
      current: form.publisherName ?? '',
      setName: form.setPublisherName,
      select: (p) =>
        form.selectPublisher ? form.selectPublisher(p) : form.setPublisherName?.(p.name)
    };
  }
  return {
    kind: 'creator',
    label: '作者',
    current: form.authorName ?? '',
    setName: (v) => form.setAuthorName?.(v),
    select: (p) => (form.selectAuthor ? form.selectAuthor(p) : form.setAuthorName?.(p.name))
  };
}

/**
 * パッチを当てたあとの持ち主の種類。対応表へ覚える先（作者 = クリエイター / サークル = 出版社）を決める。
 * 購入ページ以外は常に creator。必須欄で直接確定した値（primaryEntity）は取り込み前の種類の欄へ入る
 */
export function ownerKindAfter(
  form: MetadataImportFormBridge,
  patch: MetadataPatch
): 'creator' | 'publisher' {
  if (!form.setPublisherName) return 'creator';
  const before = form.purchaseOwnerKind ?? 'publisher';
  if (patch.primaryEntity !== undefined) return before === 'author' ? 'creator' : 'publisher';
  if (patch.purchaseAuthor !== undefined) return 'creator';
  if (patch.publisherName !== undefined) return 'publisher';
  return before === 'author' ? 'creator' : 'publisher';
}

export function currentValuesOf(form: MetadataImportFormBridge): CurrentFormValues {
  return {
    title: form.title,
    primaryCreatorName: primaryEntityFieldOf(form).current,
    // 作者の id はプラン判定（定期購読）だけが使う。購入ページの作者はプランを持たない
    primaryCreatorId: form.setPublisherName === undefined ? (form.authorId ?? null) : null,
    primaryOwnerKind: form.setPublisherName ? (form.purchaseOwnerKind ?? 'publisher') : undefined,
    publisherName: form.publisherName,
    seriesName: form.seriesName,
    volNumber: form.volNumber,
    releaseDate: form.releaseDate,
    releasedAt: splitReleaseFormValue(form.releaseDate).releasedAt,
    url: form.url,
    hasThumbnail: form.hasThumbnail,
    hasDescription: form.hasDescription,
    hasCollectedArticle: form.hasCollectedArticle,
    hasListPrice: form.hasListPrice,
    contentTypeId: form.contentTypeId,
    maturityRatingId: form.maturityRatingId
  };
}

interface ApplyParams {
  form: MetadataImportFormBridge;
  patch: MetadataPatch;
  target: 'main' | 'variant';
  slotId: string;
  updateSlot: (slotId: string, changes: Partial<FileSlot>) => void;
}

/** パッチをフォーム / スロットへ流す */
export function applyMetadataPatchToForm({
  form,
  patch,
  target,
  slotId,
  updateSlot
}: ApplyParams): void {
  if (target === 'variant') {
    updateSlot(slotId, {
      ...(patch.contentTypeId !== undefined ? { contentTypeId: patch.contentTypeId } : {}),
      ...(patch.creators ? { creators: patch.creators } : {}),
      ...(patch.tags ? { tags: patch.tags } : {})
    });
    return;
  }

  if (patch.contentTypeId !== undefined) form.setContentTypeId(patch.contentTypeId);
  if (patch.maturityRatingId !== undefined) form.setMaturityRatingId?.(patch.maturityRatingId);
  if (patch.title !== undefined) form.setTitle(patch.title);
  if (patch.releaseDate !== undefined) {
    // 日付だけのパッチで日付が同じなら、フォームの時刻は残る
    const now = splitReleaseFormValue(form.releaseDate);
    const merged = mergeReleaseDateTime(
      { date: now.releaseDate, at: now.releasedAt },
      { date: patch.releaseDate, at: patch.releasedAt }
    );
    form.setReleaseDate(formValueOf(merged.date, merged.at));
  }
  if (patch.publisherName !== undefined) {
    // 引けていれば id ごと確定する（名前だけ渡すと同名別人に化ける）
    if (patch.publisherId !== undefined && form.selectPublisher) {
      form.selectPublisher({ id: patch.publisherId, name: patch.publisherName });
    } else {
      form.setPublisherName?.(patch.publisherName);
    }
  }

  if (patch.purchaseAuthor !== undefined) {
    // 引けていれば id ごと確定する（書くと種類も作者側へ切り替わる）
    if (patch.purchaseAuthor.id !== null && form.selectPurchaseAuthor) {
      form.selectPurchaseAuthor({ id: patch.purchaseAuthor.id, name: patch.purchaseAuthor.name });
    } else {
      form.setPurchaseAuthorName?.(patch.purchaseAuthor.name);
    }
  }

  // 採録レーン。鍵は保存が書き、保存後の attach は同じ鍵の冪等確認になる。
  // サムネ（patch.thumbnailUrl）は fetch → File 化が要るので純関数のここでは触らない（配線フックの仕事）
  if (patch.platformId !== undefined) form.setPlatformId?.(patch.platformId);
  if (patch.externalId !== undefined) form.setExternalId?.(patch.externalId);
  if (patch.url !== undefined) form.setUrl?.(patch.url);
  if (patch.description !== undefined) form.setDescription?.(patch.description);
  if (patch.listPrice !== undefined) form.setListPrice?.(patch.listPrice);
  if (patch.planName !== undefined) form.setPlanName?.(patch.planName);

  const primary = primaryEntityFieldOf(form);
  if (patch.primaryCreatorName !== undefined) primary.setName(patch.primaryCreatorName);
  if (patch.seriesName !== undefined) form.setSeriesName?.(patch.seriesName);
  if (patch.volNumber !== undefined) form.setVolNumber?.(patch.volNumber);
  if (patch.creators) form.setCreators(patch.creators);
  if (patch.tags) form.setTags(patch.tags);

  // 定期購読 / SNS は作者名が必須。代表者が取れなかった（ComicInfo / epub）ときは
  // 取り込んだクレジットの代表者で埋める
  if (
    form.setAuthorName &&
    !form.authorName?.trim() &&
    patch.primaryCreatorName === undefined &&
    patch.creators
  ) {
    const name = pickPrimaryAuthorName(patch.creators);
    if (name) form.setAuthorName(name);
  }

  // 必須欄で直接確定した値が最後。候補から選んでいれば id ごと入る
  if (patch.primaryEntity) {
    if (patch.primaryEntity.id != null) {
      primary.select({ id: patch.primaryEntity.id, name: patch.primaryEntity.name });
    } else {
      primary.setName(patch.primaryEntity.name);
    }
  }
}
