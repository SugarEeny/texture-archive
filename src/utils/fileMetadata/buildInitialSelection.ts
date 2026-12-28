// 取り込みダイアログを開いたときの既定チェック状態を決める。純関数。
//
// 方針: 空欄の項目は取り込んでよい。ユーザーが自分で打ち直した値は勝手に消さない。
// ただしタイトルだけは useAutoTitleFromFileName がファイル名で先に埋めてしまうため、
// その自動値と一致する場合は「未入力」と同じ扱いにする。

import type { ExtractedMetadata } from './types';
import type { MetadataSelection, MetadataSelectionTag } from './applyMetadataImport';
import { resolveCreatorRoles, UNASSIGNED_ROLE } from './resolveCreatorRoles';
import { mergedPrimaryEntity } from './mergedPrimaryEntity';
import { addsReleaseTime } from '../releaseDateTime';
import { effectiveAuthorId, planNameFor } from './applyMetadataImport';

export interface CurrentFormValues {
  title: string;
  /** 必須欄が作者のページで、候補から確定している作者の id（プランの作者判定に使う） */
  primaryCreatorId?: number | null;
  /** 必須欄（purchase = サークル / 作者、定期購読・SNS = 作者）の現在値 */
  primaryCreatorName?: string;
  /** 購入ページで今選んでいる持ち主の種類（primaryCreatorName はその種類の値）。持たないページでは undefined */
  primaryOwnerKind?: 'publisher' | 'author';
  publisherName?: string;
  seriesName?: string;
  volNumber?: string;
  /** フォームの値のまま（`YYYY-MM-DD` か `YYYY-MM-DD HH:mm`）。日付の判定は日付の部分だけで行う */
  releaseDate?: string;
  /** 作品の日時（UTC の ISO か null）。送り直された時刻を作品へ足すかの判定に使う */
  releasedAt?: string | null;
  /** 採録レーンの反映先。持たないページ / ファイル由来では undefined のまま */
  url?: string;
  hasThumbnail?: boolean;
  /** 作品に紹介文（Content.description）が既にあるか。あれば既定 OFF（再取り込みで上書きしない） */
  hasDescription?: boolean;
  /**
   * この採録から作った記事（kind='post'）が既に作品にあるか。あれば既定 OFF（二重に作らない）。
   * 追加ページは null / undefined のまま＝本文があれば既定 ON
   */
  hasCollectedArticle?: boolean | null;
  /**
   * 既に priceType='list' の PriceRecord があるか。あれば既定 OFF（再取り込みで増やさない）。
   * 追加ページ（欄自体に上書きの概念が無い）では常に undefined のまま＝既定 ON
   */
  hasListPrice?: boolean;
  /**
   * 既に priceType='paid' の PriceRecord があるか。編集ページの補完で既にあれば既定 OFF
   * （取り込むと保存後の副作用がもう1件作って支出が二重になる）
   */
  hasPaidPrice?: boolean;
  /** フォームの現在の作品形式。空なら採録の作品形式レーンを既定 ON にする */
  contentTypeId?: string;
  /** フォームの現在のレーティング。空なら採録のレーティングレーンを既定 ON にする */
  maturityRatingId?: string;
}

export interface KnownTag {
  id: number;
  name: string;
  primaryParentTitle?: string | null;
}

export interface InitialSelectionOptions {
  /** 拡張子を除いたファイル名（useAutoTitleFromFileName が入れる値） */
  autoTitle: string;
  /** タグマスタ。ここに一致した語だけを既定で選択済みにする */
  knownTags: KnownTag[];
  /**
   * CreatorType マスタの id 一覧。渡すと、ここに無いロールは作者へ丸める。
   * マスタは環境によって入れ替わるため、存在しない id を初期値にして Select が空になるのを防ぐ
   */
  creatorTypeIds?: string[];
  /** 役割の導出に使う作品形式。取り込みダイアログで選ばれている値を渡す */
  contentTypeId?: string;
  /**
   * 購入ページ（出版社欄を持つページ）かどうか。true のときだけ primaryCreator / publisher を
   * 「サークル / 作者」1行に畳む（mergedPrimaryEntity）。既定 false
   */
  showPublisher?: boolean;
}

function isReplaceable(currentValue: string | undefined): boolean {
  return !currentValue?.trim();
}

/** 日付が同じで、届いた日時を作品へ足すだけか（日付が入っている作品でも既定で選ぶ） */
function addsTimeTo(current: CurrentFormValues, metadata: ExtractedMetadata): boolean {
  if (!metadata.releaseDate) return false;
  const date = current.releaseDate?.trim().split(' ')[0] || null;
  return addsReleaseTime(
    { date, at: current.releasedAt ?? null },
    { date: metadata.releaseDate, at: metadata.releasedAt }
  );
}

function toSelectionTag(known: KnownTag): MetadataSelectionTag {
  return { id: known.id, name: known.name, primaryParentTitle: known.primaryParentTitle ?? null };
}

/**
 * 既定で選ぶタグ。採録レーンの tagIds（サーバが別名 → 本体で解決済み）があれば id で引き、
 * 無い / 空なら名前一致にフォールバックする。名前が一致しなければ候補のまま
 */
function matchedTags(metadata: ExtractedMetadata, knownTags: KnownTag[]): MetadataSelectionTag[] {
  // NFC 正規化: macOS のファイル名由来の NFD と DB 側 NFC を突き合わせるため（entityResolver と同じ理由）
  const byName = new Map(knownTags.map((t) => [t.name.normalize('NFC'), t]));
  const byId = new Map(knownTags.map((t) => [t.id, t]));
  const selected: MetadataSelectionTag[] = [];
  const push = (known: KnownTag) => {
    if (!selected.some((t) => t.id === known.id)) selected.push(toSelectionTag(known));
  };
  metadata.tagNames.forEach((name, i) => {
    const byIds = (metadata.tagIds?.[i] ?? []).flatMap((id) => byId.get(id) ?? []);
    if (byIds.length > 0) {
      byIds.forEach(push);
      return;
    }
    const known = byName.get(name.normalize('NFC'));
    if (known) push(known);
  });
  return selected;
}

export function buildInitialSelection(
  metadata: ExtractedMetadata,
  current: CurrentFormValues,
  options: InitialSelectionOptions
): MetadataSelection {
  const titleIsAutoFilled =
    options.autoTitle.trim() !== '' && current.title.trim() === options.autoTitle.trim();
  const creatorRoles = resolveCreatorRoles(metadata, options.contentTypeId, options.creatorTypeIds);

  // 購入ページでは primaryCreator / publisher が同じ欄を取り合うため、畳んだ行では
  // 常にどちらか一方だけを true にする（両方 true は作らない）
  const merged = mergedPrimaryEntity(metadata, options.showPublisher ?? false);
  const primaryEntityReplaceable = isReplaceable(current.primaryCreatorName);
  let primaryCreator: boolean;
  let publisher: boolean;
  if (merged) {
    primaryCreator = primaryEntityReplaceable && merged.field === 'primaryCreator';
    publisher = primaryEntityReplaceable && merged.field === 'publisher';
  } else {
    primaryCreator = Boolean(metadata.primaryCreator) && primaryEntityReplaceable;
    publisher = Boolean(metadata.publisher) && isReplaceable(current.publisherName);
  }

  return {
    title: Boolean(metadata.title) && (isReplaceable(current.title) || titleIsAutoFilled),
    titleSource: 'primary',
    primaryCreator,
    publisher,
    seriesName: Boolean(metadata.seriesName) && isReplaceable(current.seriesName),
    volNumber: metadata.volNumber != null && isReplaceable(current.volNumber),
    releaseDate:
      Boolean(metadata.releaseDate) &&
      (isReplaceable(current.releaseDate) || addsTimeTo(current, metadata)),
    // 未割当（役割を人が選んでいない）行は既定で外す。確定を押しただけで未確認の役割が入らないように
    creators: creatorRoles.map((role) => role !== UNASSIGNED_ROLE),
    creatorRoles,
    tags: matchedTags(metadata, options.knownTags),
    url: Boolean(metadata.url) && isReplaceable(current.url),
    // 追加ページは「上書き」の概念が無いので常に ON。編集ページの補完は既に定価があれば OFF
    listPrice: metadata.listPrice != null && !current.hasListPrice,
    // 取り込み済みの購入はそもそも metadata に来ない。ここで見るのは作品側の既存 paid
    purchase: metadata.purchase != null && !current.hasPaidPrice,
    thumbnail: Boolean(metadata.thumbnailUrl) && !current.hasThumbnail,
    description: Boolean(metadata.description) && !current.hasDescription,
    articleBody: Boolean(metadata.articleBody) && !current.hasCollectedArticle,
    // 候補があり、確定後の作者が候補の作者と一致するときだけ ON（外れた行は取り込まない）
    plan:
      planNameFor(
        metadata,
        { plan: true },
        effectiveAuthorId(metadata, primaryCreator, current.primaryCreatorId)
      ) !== undefined,
    // 対応表に無い（id が null）＝未割当な行は常に OFF
    contentType:
      Boolean(metadata.workFormat?.contentTypeId) && isReplaceable(current.contentTypeId),
    maturityRating:
      Boolean(metadata.ageRating?.maturityRatingId) && isReplaceable(current.maturityRatingId)
  };
}

/** 既定で1つも取り込むものが無いなら、ダイアログを自動で開く価値がない */
export function hasAnySelection(selection: MetadataSelection): boolean {
  return (
    selection.title ||
    selection.primaryCreator ||
    selection.publisher ||
    selection.seriesName ||
    selection.volNumber ||
    selection.releaseDate ||
    selection.creators.some(Boolean) ||
    selection.tags.length > 0 ||
    selection.url ||
    selection.listPrice ||
    selection.purchase ||
    selection.thumbnail ||
    selection.description ||
    selection.articleBody ||
    selection.plan ||
    selection.contentType ||
    selection.maturityRating
  );
}
