// 採録の解決結果（サーバが読むだけで返す応答）→ 取り込みの中間表現（値だけ）。純関数。
//
// **ダイアログの文脈（CollectedDialogContext）を作らない**ので、対応表 API の型を引き込まない。
// 分けてあるのは**サーバの一括反映が同じ写し替えを使う**ためで、サーバの tsconfig は
// DOM lib を持たず、fetch 依存の型が 1 つでも連鎖に入るとモジュールごと読めなくなる
// （型検査は import した先のモジュール全体に及ぶ。使う関数だけでは切れない）。

import type { CollectedResolved } from '../../../server/helpers/inbox/collectedDtoTypes';
import { collectedReleaseDateTime } from '../releaseDateTime';
import type { ExtractedMetadata } from '../fileMetadata/types';
import { canonicalTags } from './canonicalTags';

export interface CollectedMetadataOptions {
  /** 金額の欄が持つ通貨。無い通貨の定価は載せない（Select に出せない値を入れない） */
  supportedCurrencies: readonly string[];
  /** 定価を取り込んでよい経路か */
  canSetListPrice: boolean;
}

/** 値の写し替え。`purchase` は文脈側でも使うので一緒に返す（取り込み済みなら null） */
export function buildCollectedMetadata(
  resolved: CollectedResolved,
  opts: CollectedMetadataOptions
): { metadata: ExtractedMetadata; purchase: CollectedResolved['purchase'] } {
  const { collected } = resolved;
  const { payload } = collected;
  const ids = resolved.resolved;
  const release = collectedReleaseDateTime(payload);
  const tags = canonicalTags(ids.tags);

  const metadata: ExtractedMetadata = {
    source: 'collected',
    title: payload.title,
    altTitle: payload.altTitle,
    // サイト上の ID（対応表）で決まったときは**マスタの名前**、末尾にイベントなどの告知が付いていれば
    // 除いた名前。欄に出る名前 = 保存される作者にする（名前で引き直した別人が保存されない）
    primaryCreator: ids.primaryCreator?.creatorName ?? payload.primaryCreator,
    // 役割と id はサーバが対応表 / マスタから引いたもの。payload.creators と同順
    creators: ids.creators.map((c) => ({
      name: c.creatorName ?? c.name,
      sourceRole: c.sourceRole,
      roleId: c.roleId,
      creatorId: c.creatorId
    })),
    // 別名は本来の名前で 1 つにまとめる（届いた表記のままだと要確認に未登録として並ぶ）
    tagNames: tags.map((t) => t.name),
    tagIds: tags.map((t) => t.tagIds),
    // 主たる作者と同じく、サイト上の ID で決まったときは**マスタの名前**（欄に出る名前 = 保存される名前）
    publisher: ids.publisher?.publisherName ?? payload.publisher,
    seriesName: payload.seriesName,
    volNumber: payload.volNumber,
    releaseDate: release.date,
    url: collected.url,
    description: payload.description,
    // 鍵は常に。選択項目ではなく、取り込むなら必ずフォームの既存欄へ入る
    platformId: collected.platformId,
    externalId: collected.externalId
  };

  if (
    opts.canSetListPrice &&
    payload.price !== undefined &&
    payload.currency !== undefined &&
    opts.supportedCurrencies.includes(payload.currency)
  ) {
    metadata.listPrice = { price: payload.price, currency: payload.currency };
  }
  if (collected.thumbnailUrl !== null) metadata.thumbnailUrl = collected.thumbnailUrl;
  // NFC 名前の完全一致 / 同名ちょうど 1 件で引けた id だけ。null はキーごと持たない
  if (ids.publisher?.id != null) metadata.publisherId = ids.publisher.id;
  if (ids.series?.id != null) metadata.seriesId = ids.series.id;
  if (ids.primaryCreator?.creatorId != null) {
    metadata.primaryCreatorId = ids.primaryCreator.creatorId;
  }
  // payload に無ければ resolved 側も null（未割当の id null とは別に「レーンが無い」を区別する）
  if (release.at) metadata.releasedAt = release.at;
  if (ids.workFormat) metadata.workFormat = ids.workFormat;
  if (ids.ageRating) metadata.ageRating = ids.ageRating;

  // 必要額を満たすプラン。id は流さない（フォームが名前一致で planId を付ける）
  if (resolved.planSuggestion) {
    const { creatorId, name, fee, currency, requiredFee } = resolved.planSuggestion;
    metadata.plan = { creatorId, name, fee, currency, requiredFee };
  }

  // 取り込み済み（linked）の購入は出さない。再取り込みで支出が二重になる
  const purchase = resolved.purchase?.linked === false ? resolved.purchase : null;
  if (purchase) {
    metadata.purchase = {
      price: purchase.price,
      currency: purchase.currency,
      purchasedAt: purchase.purchasedAt
    };
  }

  return { metadata, purchase };
}
