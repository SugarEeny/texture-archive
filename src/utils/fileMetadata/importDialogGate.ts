// 取り込みダイアログを自動で開くかどうかの判定。純関数。
//
// 「聞くことがあるときだけ開く」を1つの式にまとめる。開く理由は3つあり、
// どれか1つでも当てはまれば開く。

import type { MetadataSelection } from './applyMetadataImport';
import { hasAnySelection } from './buildInitialSelection';

export type RequiredFieldId = 'contentTypeId' | 'title' | 'primaryEntity';

export interface RequiredFieldsInput {
  target: 'main' | 'variant';
  contentTypeId: string;
  title: string;
  /**
   * 購入 = サークル / 作者、定期購読・SNS = 作者。
   * その欄を持たないページでは undefined（＝求めない）
   */
  primaryEntityName?: string;
  /**
   * 作品形式を求めない。採録由来で main にファイルが無いときに true にする。
   * 形式はファイル投下時の自動判定に任せ、採録ダイアログと解析ダイアログで 2 回聞かない（判断 4-4）
   */
  skipContentType?: boolean;
}

function isBlank(value: string | undefined): boolean {
  return !value?.trim();
}

/**
 * 保存時に弾かれる必須項目のうち、まだ埋まっていないものを返す。
 * 判定は保存時 validation（runAddValidation / 各 useAddXxxForm / validateVariantSlots）と1対1。
 */
export function missingRequiredFields(input: RequiredFieldsInput): RequiredFieldId[] {
  const missing: RequiredFieldId[] = [];
  if (!input.skipContentType && isBlank(input.contentTypeId)) missing.push('contentTypeId');
  // タイトルと代表者は作品共通。差分スロットが持つ必須は自分の作品形式だけ
  if (input.target === 'variant') return missing;
  if (isBlank(input.title)) missing.push('title');
  if (input.primaryEntityName !== undefined && isBlank(input.primaryEntityName)) {
    missing.push('primaryEntity');
  }
  return missing;
}

export type ImportDialogReason = 'contentTypeAmbiguous' | 'importable' | 'missingRequired';

export interface ImportDialogGateInput {
  /** 解析できなかったときは null */
  selection: MetadataSelection | null;
  contentTypeChoices: readonly { id: string }[];
  missingRequired: readonly RequiredFieldId[];
}

export function importDialogReasons(input: ImportDialogGateInput): ImportDialogReason[] {
  const reasons: ImportDialogReason[] = [];
  // 候補が1つ以下なら聞く意味がない（拡張子だけで決まる）
  if (input.contentTypeChoices.length > 1) reasons.push('contentTypeAmbiguous');
  if (input.selection && hasAnySelection(input.selection)) reasons.push('importable');
  if (input.missingRequired.length > 0) reasons.push('missingRequired');
  return reasons;
}

export function shouldOpenImportDialog(input: ImportDialogGateInput): boolean {
  return importDialogReasons(input).length > 0;
}
