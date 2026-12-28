// 取り込みダイアログの「要確認」（人の判断が要るものだけ）を組み立てる。純関数（React 非依存）。
//
// 「どの行が出るか」は表で網羅テストできる形に保つ（docs/patterns.md）。更新そのものは
// 呼び出し側（配線フック）が既存の state.update / state.setContentTypeId 等へ落とす。

import type { ExtractedMetadata } from './types';
import type { MetadataSelection } from './applyMetadataImport';
import { UNASSIGNED_ROLE } from './resolveCreatorRoles';
import type { RequiredFieldId } from './importDialogGate';

/**
 * 作品形式 / レーティングの行のうち、要確認の判定に要る分だけ。
 * useImportDialogState の TermRow と構造的に互換（余分なフィールドがあっても渡せる）
 */
export interface TermRowInput {
  /** サイト表記（払い出し元の言葉そのまま） */
  sourceTerm: string;
  /** 現在の解決先 id。'' は未選択 = 未解決 */
  value: string;
  choices: { id: string; name: string }[];
  checked: boolean;
}

export type ReviewRow =
  | { kind: 'contentType'; choices: { id: string; name: string }[]; value: string }
  | { kind: 'role'; index: number; name: string; sourceRole: string; checked: boolean }
  | { kind: 'tag'; name: string }
  | {
      kind: 'term';
      termKind: 'workFormat' | 'ageRating';
      sourceTerm: string;
      value: string | null;
      options: { id: string; name: string }[];
    }
  | { kind: 'required'; field: 'title' | 'primaryEntity'; label: string; value: string };

export interface ReviewInput {
  metadata: ExtractedMetadata | null;
  target: 'main' | 'variant';
  selection: MetadataSelection | null;
  /** metadata.creators と同じ並びの、いま選ばれている役割（ユーザーの上書きを含む） */
  creatorRoles: string[];
  /** タグマスタの登録済み名。ここに無い名前だけを「未登録」として出す（NFC 突き合わせ） */
  knownTagNames: readonly string[];
  /** 「外す」を選んだタグ名 */
  dismissedTagNames: readonly string[];
  contentTypeChoices: readonly { id: string; name: string }[];
  contentTypeId: string;
  /** 採録由来のときだけ。無ければ term の行は出ない */
  workFormatRow: TermRowInput | null;
  maturityRatingRow: TermRowInput | null;
  /** 表示すべき必須欄。useImportDialogState.visibleRequired と同じ形（一度触ったら埋まっても残す） */
  visibleRequired: readonly RequiredFieldId[];
  requiredTitle: string;
  requiredPrimaryEntityName: string;
  /** 必須欄（代表者）の呼び名。購入 = サークル / 作者、他 = 作者 */
  primaryCreatorLabel: string;
}

function normalize(name: string): string {
  return name.trim().normalize('NFC');
}

function contentTypeRow(input: ReviewInput): ReviewRow | null {
  if (input.contentTypeChoices.length <= 1) return null;
  return {
    kind: 'contentType',
    choices: input.contentTypeChoices.map((c) => ({ ...c })),
    value: input.contentTypeId
  };
}

function requiredRows(input: ReviewInput): ReviewRow[] {
  if (input.target !== 'main') return [];
  const rows: ReviewRow[] = [];
  if (input.visibleRequired.includes('title')) {
    rows.push({ kind: 'required', field: 'title', label: 'タイトル', value: input.requiredTitle });
  }
  if (input.visibleRequired.includes('primaryEntity')) {
    rows.push({
      kind: 'required',
      field: 'primaryEntity',
      label: input.primaryCreatorLabel,
      value: input.requiredPrimaryEntityName
    });
  }
  return rows;
}

function roleRows(input: ReviewInput): ReviewRow[] {
  const creators = input.metadata?.creators ?? [];
  const rows: ReviewRow[] = [];
  creators.forEach((creator, index) => {
    if (input.creatorRoles[index] !== UNASSIGNED_ROLE) return;
    rows.push({
      kind: 'role',
      index,
      name: creator.name,
      sourceRole: creator.sourceRole,
      checked: input.selection?.creators[index] ?? false
    });
  });
  return rows;
}

function termRows(input: ReviewInput): ReviewRow[] {
  if (input.target !== 'main') return [];
  const rows: ReviewRow[] = [];
  if (input.workFormatRow && input.workFormatRow.value === '') {
    rows.push({
      kind: 'term',
      termKind: 'workFormat',
      sourceTerm: input.workFormatRow.sourceTerm,
      value: null,
      options: input.workFormatRow.choices.map((c) => ({ ...c }))
    });
  }
  if (input.maturityRatingRow && input.maturityRatingRow.value === '') {
    rows.push({
      kind: 'term',
      termKind: 'ageRating',
      sourceTerm: input.maturityRatingRow.sourceTerm,
      value: null,
      options: input.maturityRatingRow.choices.map((c) => ({ ...c }))
    });
  }
  return rows;
}

function tagRows(input: ReviewInput): ReviewRow[] {
  const known = new Set(input.knownTagNames.map(normalize));
  const dismissed = new Set(input.dismissedTagNames.map(normalize));
  const seen = new Set<string>();
  const rows: ReviewRow[] = [];
  for (const raw of input.metadata?.tagNames ?? []) {
    const name = normalize(raw);
    if (known.has(name) || dismissed.has(name) || seen.has(name)) continue;
    seen.add(name);
    rows.push({ kind: 'tag', name: raw });
  }
  return rows;
}

/**
 * 「要確認」= 人の判断が要るものだけを、上から順に決める並びで組み立てる。
 * 並び: contentType → required → role → term → tag。
 */
export function buildReviewRows(input: ReviewInput): ReviewRow[] {
  const rows: ReviewRow[] = [];
  const ct = contentTypeRow(input);
  if (ct) rows.push(ct);
  rows.push(...requiredRows(input));
  rows.push(...roleRows(input));
  rows.push(...termRows(input));
  rows.push(...tagRows(input));
  return rows;
}
