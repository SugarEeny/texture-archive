// 採録由来のダイアログだけが持つ「選択状態の算出」をまとめる。useImportDialogState から
// 切り出したのは、本体が 300 行の目安に近づいていたため（挙動不変・置き場を変えただけ）。
//
// 扱うのは3つ: ①役割の「覚える差分」②作品形式・レーティングの行（TermRow）③用語の「覚える差分」。
// 未割当のレーティング行だけが持つ内部 state（maturityRatingOverride）もここに閉じ込める
// （作品形式は既存の contentTypeId 状態を共有するのでここでは state を持たない）。
//
// TermRow は buildReviewRows / buildReadyCards の TermRowInput と構造的に互換な最小形
// （value/choices/checked/sourceTerm だけ）。見た目（Select・チェックボックス）は
// ImportReviewSection / ImportReadySection 側が担うので、ここにコールバックは持たない。

import { useState } from 'react';
import type { ExtractedMetadata } from '../../../utils/fileMetadata/types';
import type { MetadataSelection } from '../../../utils/fileMetadata/applyMetadataImport';
import { buildRoleAliasChanges } from '../../../utils/collected/buildRoleAliasChanges';
import { buildTermAliasChange } from '../../../utils/collected/buildTermAliasChanges';
import type { TermAliasChange } from '../../../utils/collected/buildTermAliasChanges';
import type {
  CollectedDialogContext,
  RoleAliasChange
} from '../../../utils/collected/collectedTypes';

export interface TermRow {
  sourceTerm: string;
  /** 現在の解決先 id。'' は未選択 = 未解決 */
  value: string;
  choices: { id: string; name: string }[];
  checked: boolean;
}

interface Params {
  metadata: ExtractedMetadata | null;
  /** 採録由来のときだけ。無ければ差分は常に空 */
  collected?: CollectedDialogContext;
  selection: MetadataSelection | null;
  creatorRoles: string[];
  /** 作品形式のラジオ（ImportReviewSection の contentType 行）と共有する state */
  contentTypeId: string;
  /** ダイアログを開いた時点のフォームの作品形式。「触ったか」の基準値 */
  currentContentTypeId: string;
  contentTypes: { id: string; name: string }[];
  maturityRatings: { id: string; name: string }[];
  canChangeContentType: boolean;
}

export function useCollectedSelectionState({
  metadata,
  collected,
  selection,
  creatorRoles,
  contentTypeId,
  currentContentTypeId,
  contentTypes,
  maturityRatings,
  canChangeContentType
}: Params) {
  // レーティングには既存の作品形式ラジオのような共有 state が無いので、行専用に持つ
  // （未割当のときだけ意味を持つ。null = まだ何も選んでいない）
  const [maturityRatingOverride, setMaturityRatingOverride] = useState<string | null>(null);

  // 覚える差分（役割）は採録由来のときだけ。人が確定した（チェック済み・役割あり）行から取る
  const aliasChanges: RoleAliasChange[] =
    collected && metadata && selection
      ? buildRoleAliasChanges(metadata.creators, creatorRoles, selection.creators)
      : [];

  // 作品形式のラジオと行は同じ contentTypeId を書く。触った（＝現在値から変わった）ら、
  // どちらを触ったかに関係なく最後の値が勝つ
  const contentTypeTouched = contentTypeId !== currentContentTypeId;

  const workFormatRow: TermRow | null =
    metadata?.workFormat && canChangeContentType && contentTypes.length > 0 && selection
      ? {
          sourceTerm: metadata.workFormat.name,
          choices: contentTypes,
          value: contentTypeTouched ? contentTypeId : (metadata.workFormat.contentTypeId ?? ''),
          checked: contentTypeTouched || selection.contentType
        }
      : null;

  const maturityRatingRow: TermRow | null =
    metadata?.ageRating && maturityRatings.length > 0 && selection
      ? {
          sourceTerm: metadata.ageRating.name,
          choices: maturityRatings,
          value: maturityRatingOverride ?? metadata.ageRating.maturityRatingId ?? '',
          checked: selection.maturityRating
        }
      : null;

  // 覚える差分（用語）も採録由来のときだけ。人が確定した（チェック済み）行の値から取る
  const termAliasChanges: TermAliasChange[] =
    collected && metadata
      ? [
          workFormatRow &&
            metadata.workFormat &&
            buildTermAliasChange(
              'workFormat',
              metadata.workFormat.name,
              metadata.workFormat.contentTypeId,
              workFormatRow.checked ? workFormatRow.value : null
            ),
          maturityRatingRow &&
            metadata.ageRating &&
            buildTermAliasChange(
              'ageRating',
              metadata.ageRating.name,
              metadata.ageRating.maturityRatingId,
              maturityRatingRow.checked ? maturityRatingRow.value : null
            )
        ].filter((c): c is TermAliasChange => c !== null)
      : [];

  return {
    aliasChanges,
    termAliasChanges,
    workFormatRow,
    maturityRatingRow,
    setMaturityRatingOverride,
    /** buildImportPatch のあとで patch.maturityRatingId に上乗せする値。無ければ undefined */
    maturityRatingOverride:
      maturityRatingRow?.checked && maturityRatingOverride ? maturityRatingOverride : undefined
  };
}
