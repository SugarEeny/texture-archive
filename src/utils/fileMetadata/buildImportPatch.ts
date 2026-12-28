// 取り込みダイアログの状態（作品形式・取り込みチェック・必須欄の直接入力）を
// 1つのパッチへ合成する。純関数。
//
// applyMetadataImport は「抽出値 → パッチ」に専念させ、ダイアログ固有の
// 上乗せ（形式と必須欄）だけをここで重ねる。

import {
  applyMetadataImport,
  effectiveAuthorId,
  planNameFor,
  type MetadataPatch,
  type MetadataSelection,
  type MetadataSelectionCreator,
  type MetadataSelectionTag
} from './applyMetadataImport';
import type { ExtractedMetadata } from './types';

export interface ImportDialogState {
  contentTypeId: string;
  /** 解析できなかったときは null（形式と必須欄だけのダイアログになる） */
  selection: MetadataSelection | null;
  /** 未入力の必須項目にダイアログ内で直接入れた値 */
  required: { title?: string; primaryEntity?: { id: number | null; name: string } };
}

interface Params {
  metadata: ExtractedMetadata | null;
  state: ImportDialogState;
  current: {
    contentTypeId: string;
    creators: MetadataSelectionCreator[];
    tags: MetadataSelectionTag[];
    primaryCreatorId?: number | null;
  };
  /** variant スロットはタイトル等を持たないので作者・タグと作品形式だけ当てる */
  target: 'main' | 'variant';
  /** 代表者が入る欄（applyMetadataImport へそのまま渡す）。購入ページは 'purchaseOwner' */
  primaryEntityKind?: 'creator' | 'purchaseOwner';
}

export function buildImportPatch({
  metadata,
  state,
  current,
  target,
  primaryEntityKind
}: Params): MetadataPatch {
  const patch: MetadataPatch =
    metadata && state.selection
      ? applyMetadataImport({
          metadata,
          selection: state.selection,
          current,
          target,
          primaryEntityKind
        })
      : {};

  // 変えていない欄まで載せるとフォーム側で余計な setter が走る
  if (state.contentTypeId && state.contentTypeId !== current.contentTypeId) {
    patch.contentTypeId = state.contentTypeId;
  }

  if (target === 'variant') return patch;

  // 必須欄はダイアログの一番下にあり、取り込みチェックより後に触るので優先する
  if (state.required.title !== undefined) patch.title = state.required.title;
  if (state.required.primaryEntity !== undefined)
    patch.primaryEntity = state.required.primaryEntity;

  // プランは最終的に確定する作者で決める（必須欄で別の作者に変えたら外し、候補の作者を選べば入れる）
  if (metadata && state.selection) {
    // 必須欄で直接確定した作者があればそれが最終。無ければ applyMetadataImport と同じ判定
    const authorId = state.required.primaryEntity
      ? state.required.primaryEntity.id
      : effectiveAuthorId(metadata, state.selection.primaryCreator, current.primaryCreatorId);
    const planName = planNameFor(metadata, state.selection, authorId);
    if (planName !== undefined) patch.planName = planName;
    else delete patch.planName;
  }

  return patch;
}
