// サーバの resolved 応答（読むだけ・何も書かない）を、取り込みダイアログが読む中間表現へ写す。純関数。
//
// 値は ExtractedMetadata の採録レーンへ、ダイアログの案内と副作用に要る文脈は
// CollectedDialogContext へ分ける。「何を取り込むか」を決めるのはこの先の人の確定。

import type { CollectedResolved } from '../../../server/helpers/inbox/collectedDtoTypes';
import type { ExtractedMetadata } from '../fileMetadata/types';
import type { CollectedDialogContext } from './collectedTypes';
import { buildCollectedMetadata } from './buildCollectedMetadata';
import { imagesPreviewUrlOf } from './collectedFilesImport';
import { buildCollectedDialogFileSets } from './collectedFilesChoice';

export interface ToExtractedMetadataOptions {
  /** 追加ページには作品がまだ無いので、引き取りと記事の判断はしない */
  target: 'add' | 'edit';
  /** フォームの通貨 Select が持つ値。無い通貨の定価は載せない（Select に出せない値を入れない） */
  supportedCurrencies: readonly string[];
  /**
   * 定価を取り込んでよいページか（購入の追加ページ / 編集ページ）。
   * 追加ページはフォームの価格欄へ、編集ページは価格欄が無いので保存後の副作用で PriceRecord を作る
   */
  canSetListPrice: boolean;
  /** 編集ページ: 作品の現在の鍵。両方揃っているときだけ渡す */
  existingKey?: { platformId: number; externalId: string } | null;
}

export interface CollectedExtraction {
  metadata: ExtractedMetadata;
  context: CollectedDialogContext;
}

export function toExtractedMetadata(
  resolved: CollectedResolved,
  opts: ToExtractedMetadataOptions
): CollectedExtraction {
  const { collected } = resolved;
  const { metadata, purchase } = buildCollectedMetadata(resolved, opts);
  // 記事本文はダイアログ専用。buildCollectedMetadata（一括反映と共有）には入れない
  if (resolved.articleBody) metadata.articleBody = resolved.articleBody;

  const isEdit = opts.target === 'edit';
  const context: CollectedDialogContext = {
    collectedId: collected.id,
    platformId: collected.platformId,
    platformName: collected.platform,
    externalId: collected.externalId,
    linkedContent: resolved.linkedContent,
    purchase,
    // null（contentId 無し）は false。件数をフロントで数え直さない
    hasDescription: isEdit && (resolved.hasDescription ?? false),
    // hasDescription と同じ扱い。追加ページには作品がまだ無いので常に false
    hasListPrice: isEdit && (resolved.hasListPrice ?? false),
    hasPaidPrice: isEdit && (resolved.hasPaidPrice ?? false),
    existingKey: opts.existingKey ?? null
  };

  // 作品ファイル（束）は追加ページのダイアログだけが扱う（編集ページはユーザー合意で対象外）。
  // 束が無くても空配列を入れ、「束を扱わないページ（undefined）」と区別する
  if (!isEdit) {
    context.fileSets = buildCollectedDialogFileSets(collected.id, collected.fileSetGroups);
    // 拡張のサムネイルが無ければ、作品ファイル（images）の1枚目を既定のサムネイルにする
    // （既存の buildInitialSelection がそのまま「無ければ1枚目」を実現する）
    const previewUrl = imagesPreviewUrlOf(context.fileSets);
    if (metadata.thumbnailUrl === undefined && previewUrl !== null) {
      metadata.thumbnailUrl = previewUrl;
    }
  }

  return { metadata, context };
}
