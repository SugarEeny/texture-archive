import { useMemo } from 'react';
import type { TagEntry } from './useTagForm';
import type { CreatorEntry } from './useCreatorForm';
import type { RelationDiffRow } from './relations/relationDraftDiff';
export type { VariantDiff } from './useEditFileSlots/computeVariantDiffs';
import type { VariantDiff, DiffCreatorRef } from './useEditFileSlots/computeVariantDiffs';
export type { DiffCreatorRef };

/** 差分の行を作品の項目と結びつける鍵（fieldLabels のキーと一致） */
export type ContentDiffFieldKey =
  | 'title'
  | 'contentTypeId'
  | 'maturityRatingId'
  | 'platformId'
  | 'releaseDate'
  | 'score'
  | 'volNumber'
  | 'externalId'
  | 'url'
  | 'description'
  | 'publisherName'
  | 'seriesName';

/** 持ち主などマスタの 1 件を指す参照。id が null なら未登録の名前 */
export interface DiffEntityRef {
  kind: 'publishers' | 'creators';
  id: number | null;
  name: string;
}

export interface ContentDiffFieldChange {
  key: ContentDiffFieldKey;
  label: string;
  oldValue: string;
  newValue: string;
  /** 出版社（持ち主）の行だけ。値が空のときは付かない */
  oldRef?: DiffEntityRef;
  newRef?: DiffEntityRef;
}

export interface ContentDiffValues {
  /** 持ち主（publisherName 行の参照元）。名前が空なら参照は付かない */
  ownerRef?: DiffEntityRef;
  title: string;
  contentTypeId: string;
  maturityRatingId: string;
  platformId: number | '';
  releaseDate: string;
  score: number | null;
  volNumber: string;
  externalId: string;
  url: string;
  description: string;
  publisherName: string;
  seriesName: string;
  tags: TagEntry[];
  creators: CreatorEntry[];
}

interface NamedId {
  id: string;
  name: string;
}

/** 変更確認で ID を名前に引き直すためのマスタ（大きい配列を入れない） */
export interface DiffMasterNames {
  platforms: NamedId[];
  contentTypes: NamedId[];
  maturityRatings: NamedId[];
}

/** マスタ全体から、確認画面の表示に要る id と name だけを取り出す */
export function pickDiffMasterNames(master: {
  platforms: NamedId[];
  contentTypes: NamedId[];
  maturityRatings: NamedId[];
}): DiffMasterNames {
  const pick = (list: NamedId[]): NamedId[] => list.map(({ id, name }) => ({ id, name }));
  return {
    platforms: pick(master.platforms),
    contentTypes: pick(master.contentTypes),
    maturityRatings: pick(master.maturityRatings)
  };
}

export interface ContentDiffInput {
  /** 渡すと ID の代わりに名前を出す。無ければ ID のまま */
  masterNames?: DiffMasterNames;
  initialValues: ContentDiffValues;
  currentValues: ContentDiffValues;
  variantsToDelete: Array<{ contentId: number; label: string | null }>;
  newVariantsCount: number;
  hasFileChanges?: boolean;
  /** ページ番号が変わる（既存スロットのファイルが変わる）。未指定は hasFileChanges と同じ */
  hasRebuildChanges?: boolean;
  thumbnailModified?: boolean;
  hasSlotLabelChanges?: boolean;
  hasVariantMetaChanges?: boolean;
  variantDiffs?: VariantDiff[];
  fieldLabels: {
    title: string;
    contentTypeId: string;
    maturityRatingId: string;
    platformId: string;
    releaseDate: string;
    score: string;
    volNumber: string;
    externalId: string;
    url: string;
    description: string;
    publisherName: string;
    seriesName: string;
  };
}

export interface ContentDiff {
  changedFields: ContentDiffFieldChange[];
  tagsAdded: string[];
  tagsRemoved: string[];
  creatorsAdded: DiffCreatorRef[];
  creatorsRemoved: DiffCreatorRef[];
  variantsToDelete: Array<{ contentId: number; label: string | null }>;
  newVariantsCount: number;
  hasFileChanges: boolean;
  /** 確認モーダルの「ファイルを再構築します」の条件 */
  hasRebuildChanges: boolean;
  hasThumbnailChanges: boolean;
  hasSlotLabelChanges: boolean;
  hasVariantMetaChanges: boolean;
  hasDestructiveChanges: boolean;
  hasAnyChanges: boolean;
  variantDiffs: VariantDiff[];
  /** 関連付けの差分（withRelationDiff が足す） */
  relationRows?: RelationDiffRow[];
}

/** Content.score の既定値は 0 で、0 も未評価として扱う（統計と同じ） */
function normalizeScore(v: number | null): number | null {
  return v === 0 ? null : v;
}

function scoreLabel(v: number | null) {
  const n = normalizeScore(v);
  return n === null ? '未評価' : String(n);
}

/** 確認画面に出す紹介文の長さ。比較は全文で行い、表示だけ切り詰める */
const DESCRIPTION_PREVIEW_CHARS = 40;

function descriptionLabel(v: string) {
  return v.length > DESCRIPTION_PREVIEW_CHARS ? `${v.slice(0, DESCRIPTION_PREVIEW_CHARS)}…` : v;
}

function masterLabel(v: string | number, list: NamedId[] | undefined): string {
  if (v === '') return '未設定';
  const id = String(v);
  return list?.find((m) => m.id === id)?.name ?? id;
}

export function computeContentDiff(input: ContentDiffInput): ContentDiff {
  const {
    initialValues: iv,
    currentValues: cv,
    variantsToDelete,
    newVariantsCount,
    hasFileChanges: fileChanges = false,
    hasRebuildChanges: rebuildChanges = fileChanges,
    fieldLabels: fl,
    masterNames: mn
  } = input;

  const changedFields: ContentDiff['changedFields'] = [];

  const scalarChecks: Array<[ContentDiffFieldKey, string, string]> = [
    ['title', iv.title, cv.title],
    ['releaseDate', iv.releaseDate, cv.releaseDate],
    ['volNumber', iv.volNumber, cv.volNumber],
    ['externalId', iv.externalId, cv.externalId],
    ['url', iv.url, cv.url],
    ['publisherName', iv.publisherName, cv.publisherName],
    ['seriesName', iv.seriesName, cv.seriesName]
  ];
  for (const [key, oldVal, newVal] of scalarChecks) {
    if (oldVal === newVal) continue;
    const row: ContentDiffFieldChange = { key, label: fl[key], oldValue: oldVal, newValue: newVal };
    if (key === 'publisherName') {
      if (oldVal && iv.ownerRef) row.oldRef = iv.ownerRef;
      if (newVal && cv.ownerRef) row.newRef = cv.ownerRef;
    }
    changedFields.push(row);
  }

  const masterChecks: Array<[ContentDiffFieldKey, string, string, NamedId[] | undefined]> = [
    ['contentTypeId', iv.contentTypeId, cv.contentTypeId, mn?.contentTypes],
    ['maturityRatingId', iv.maturityRatingId, cv.maturityRatingId, mn?.maturityRatings]
  ];
  for (const [key, oldVal, newVal, list] of masterChecks) {
    if (oldVal !== newVal) {
      changedFields.push({
        key,
        label: fl[key],
        oldValue: masterLabel(oldVal, list),
        newValue: masterLabel(newVal, list)
      });
    }
  }

  if (iv.description !== cv.description) {
    changedFields.push({
      key: 'description',
      label: fl.description,
      oldValue: descriptionLabel(iv.description),
      newValue: descriptionLabel(cv.description)
    });
  }

  if (normalizeScore(iv.score) !== normalizeScore(cv.score)) {
    changedFields.push({
      key: 'score',
      label: fl.score,
      oldValue: scoreLabel(iv.score),
      newValue: scoreLabel(cv.score)
    });
  }
  if (iv.platformId !== cv.platformId) {
    changedFields.push({
      key: 'platformId',
      label: fl.platformId,
      oldValue: masterLabel(iv.platformId, mn?.platforms),
      newValue: masterLabel(cv.platformId, mn?.platforms)
    });
  }

  const initTagNames = new Set(iv.tags.map((t) => t.name));
  const currTagNames = new Set(cv.tags.map((t) => t.name));
  const tagsAdded = cv.tags.filter((t) => !initTagNames.has(t.name)).map((t) => t.name);
  const tagsRemoved = iv.tags.filter((t) => !currTagNames.has(t.name)).map((t) => t.name);

  const initCreatorKeys = new Set(iv.creators.map((c) => `${c.name}:${c.roleId}`));
  const currCreatorKeys = new Set(cv.creators.map((c) => `${c.name}:${c.roleId}`));
  const creatorsAdded = cv.creators
    .filter((c) => !initCreatorKeys.has(`${c.name}:${c.roleId}`))
    .map((c) => ({ id: c.id ?? null, name: c.name }));
  const creatorsRemoved = iv.creators
    .filter((c) => !currCreatorKeys.has(`${c.name}:${c.roleId}`))
    .map((c) => ({ id: c.id ?? null, name: c.name }));

  const hasDestructiveChanges = variantsToDelete.length > 0;
  const hasThumbnailChanges = input.thumbnailModified ?? false;
  const slotLabelChanges = input.hasSlotLabelChanges ?? false;
  const variantMetaChanges = input.hasVariantMetaChanges ?? false;
  const hasAnyChanges =
    changedFields.length > 0 ||
    tagsAdded.length > 0 ||
    tagsRemoved.length > 0 ||
    creatorsAdded.length > 0 ||
    creatorsRemoved.length > 0 ||
    hasDestructiveChanges ||
    newVariantsCount > 0 ||
    fileChanges ||
    hasThumbnailChanges ||
    slotLabelChanges ||
    variantMetaChanges;

  return {
    changedFields,
    tagsAdded,
    tagsRemoved,
    creatorsAdded,
    creatorsRemoved,
    variantsToDelete,
    newVariantsCount,
    hasFileChanges: fileChanges,
    hasRebuildChanges: rebuildChanges,
    hasThumbnailChanges,
    hasSlotLabelChanges: slotLabelChanges,
    hasVariantMetaChanges: variantMetaChanges,
    hasDestructiveChanges,
    hasAnyChanges,
    variantDiffs: input.variantDiffs ?? []
  };
}

export function useContentDiff(input: ContentDiffInput): ContentDiff {
  // input はレンダーごとに新しい参照になるため、JSON.stringify による値比較で memo する意図的パターン
  const inputKey = JSON.stringify(input);
  return useMemo(
    () => computeContentDiff(input),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- inputKey が input の値変化を表す
    [inputKey]
  );
}
