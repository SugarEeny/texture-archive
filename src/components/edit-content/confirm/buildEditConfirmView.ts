import type {
  ContentDiff,
  ContentDiffFieldChange,
  ContentDiffFieldKey,
  DiffCreatorRef,
  DiffEntityRef
} from '../../../hooks/useContentDiff';
import type { RelationDiffRow } from '../../../hooks/relations/relationDraftDiff';
import type { VariantDiff } from '../../../hooks/useEditFileSlots/computeVariantDiffs';
import type { DraftChangeSummary } from '../../../utils/articleDrafts/articleDraftSummary';
import type { ConfirmEntityRef } from './confirmEntityVisual';

export type ConfirmRowKey = ContentDiffFieldKey | 'thumbnail';

export type ConfirmValue =
  | { type: 'text'; text: string }
  | { type: 'empty' }
  | { type: 'score'; score: number | null }
  | { type: 'entity'; ref: ConfirmEntityRef; kindLabel?: string }
  | { type: 'thumb'; url: string | null };

export interface ConfirmRow {
  key: ConfirmRowKey;
  label: string;
  layout: 'long' | 'short';
  old: ConfirmValue;
  new: ConfirmValue;
  /** サムネイル行の「画像を差し替え」など */
  note?: string;
}

export interface EditConfirmView {
  summary: string;
  warnings: {
    showWarnings: boolean;
    fileRebuild: { title: string; description: string } | null;
    slotDelete: { title: string; description: string; labels: string[] } | null;
  };
  rows: ConfirmRow[];
  tags: { added: string[]; removed: string[] };
  creators: { added: DiffCreatorRef[]; removed: DiffCreatorRef[] };
  articles: DraftChangeSummary | null;
  relations: RelationDiffRow[];
  variants: { caption: string; items: VariantDiff[] } | null;
  others: string[];
  confirm: { variant: 'default' | 'destructive'; label: string };
}

/**
 * 「ファイルを再構築します」の固定文言を経路で分けるための入力（無ければ従来の文言のまま）。
 * hasDeletion = 既存ファイルを削除する再構築 / false = 追加だけ。
 * unit = 'page'（画像: ページ番号）/ 'file'（動画・音声・小説: ファイルの並び）
 */
export interface FileRebuildRoute {
  hasDeletion: boolean;
  unit: 'page' | 'file';
}

export type EditConfirmViewInput = ContentDiff & {
  articleChanges?: DraftChangeSummary | null;
  fileRebuildRoute?: FileRebuildRoute;
};

/** 基本情報の並び順と、長い値（新旧を縦に積む）かどうか。並びと長短はこの表だけで決める */
const ROW_ORDER: ReadonlyArray<readonly [ContentDiffFieldKey, 'long' | 'short']> = [
  ['title', 'long'],
  ['releaseDate', 'short'],
  ['volNumber', 'short'],
  ['externalId', 'short'],
  ['url', 'long'],
  ['description', 'long'],
  ['publisherName', 'short'],
  ['seriesName', 'short'],
  ['score', 'short'],
  ['maturityRatingId', 'short'],
  ['contentTypeId', 'short'],
  ['platformId', 'short']
];

const OWNER_KIND_LABEL: Record<DiffEntityRef['kind'], string> = {
  publishers: 'サークル',
  creators: '作者'
};

function plainValue(text: string): ConfirmValue {
  return text === '' || text === '未設定' ? { type: 'empty' } : { type: 'text', text };
}

function scoreValue(text: string): ConfirmValue {
  const n = Number(text);
  return { type: 'score', score: text === '' || Number.isNaN(n) ? null : n };
}

function ownerValue(ref: DiffEntityRef | undefined, text: string, withKind: boolean): ConfirmValue {
  if (!ref) return plainValue(text);
  return {
    type: 'entity',
    ref,
    ...(withKind ? { kindLabel: OWNER_KIND_LABEL[ref.kind] } : {})
  };
}

function entityValue(kind: 'series' | 'platforms', text: string): ConfirmValue {
  return text === '' || text === '未設定'
    ? { type: 'empty' }
    : { type: 'entity', ref: { kind, id: null, name: text } };
}

function toRow(c: ContentDiffFieldChange, layout: 'long' | 'short'): ConfirmRow {
  const base = { key: c.key, label: c.label, layout };
  switch (c.key) {
    case 'score':
      return { ...base, old: scoreValue(c.oldValue), new: scoreValue(c.newValue) };
    case 'seriesName':
    case 'platformId': {
      const kind = c.key === 'seriesName' ? 'series' : 'platforms';
      return { ...base, old: entityValue(kind, c.oldValue), new: entityValue(kind, c.newValue) };
    }
    case 'publisherName': {
      // 種類が入れ替わる時だけ、どちら側かを示す
      const swapped = !!c.oldRef && !!c.newRef && c.oldRef.kind !== c.newRef.kind;
      return {
        ...base,
        old: ownerValue(c.oldRef, c.oldValue, swapped),
        new: ownerValue(c.newRef, c.newValue, swapped)
      };
    }
    default:
      return { ...base, old: plainValue(c.oldValue), new: plainValue(c.newValue) };
  }
}

function thumbnailRow(thumb: { before: string | null; after: string | null }): ConfirmRow {
  const before = thumb.before || null;
  const after = thumb.after || null;
  const note = !before && after ? '画像を設定' : before && !after ? '画像を外す' : '画像を差し替え';
  return {
    key: 'thumbnail',
    label: 'サムネイル',
    layout: 'short',
    old: { type: 'thumb', url: before },
    new: { type: 'thumb', url: after },
    note
  };
}

function buildRows(
  diff: ContentDiff,
  thumb: { before: string | null; after: string | null }
): ConfirmRow[] {
  const rows: ConfirmRow[] = [];
  for (const [key, layout] of ROW_ORDER) {
    const change = diff.changedFields.find((c) => c.key === key);
    if (change) rows.push(toRow(change, layout));
  }
  if (diff.hasThumbnailChanges) rows.push(thumbnailRow(thumb));
  return rows;
}

function plusMinus(label: string, added: number, removed: number): string | null {
  if (added === 0 && removed === 0) return null;
  const parts = [added > 0 ? `+${added}` : null, removed > 0 ? `−${removed}` : null];
  return `${label} ${parts.filter(Boolean).join(' ')}`;
}

function buildSummary(input: EditConfirmViewInput, rowCount: number): string {
  const a = input.articleChanges;
  const articleCount = a ? a.added.length + a.updated.length + a.removed.length : 0;
  const parts = [
    rowCount > 0 ? `${rowCount} 項目の変更` : null,
    plusMinus('タグ', input.tagsAdded.length, input.tagsRemoved.length),
    plusMinus('クリエイター', input.creatorsAdded.length, input.creatorsRemoved.length),
    articleCount > 0 ? `記事 ${articleCount}` : null,
    input.relationRows?.length ? `関連付け ${input.relationRows.length}` : null,
    input.variantDiffs.length > 0 ? `バリアント ${input.variantDiffs.length}` : null
  ];
  return parts.filter((p): p is string => p !== null).join(' ・ ');
}

const LEGACY_REBUILD_DESCRIPTION =
  '削除したページのブックマーク・進捗データは削除され、残るページのデータは新しいページ番号に引き継がれます。';

/** 再構築の固定文言。ブックマークの行方は別の節で出すので、ここは進捗データの話だけにする */
function rebuildDescription(route: FileRebuildRoute | undefined): string {
  if (!route) return LEGACY_REBUILD_DESCRIPTION;
  if (!route.hasDeletion) return 'この作品の進捗データはリセットされます。';
  return route.unit === 'page'
    ? '削除するページの進捗データは削除され、残るページの進捗は新しいページ番号へ引き継ぎます。'
    : '削除するファイルの進捗データは削除され、残るファイルの進捗は新しいファイルの並びへ引き継ぎます。';
}

function buildWarnings(input: EditConfirmViewInput): EditConfirmView['warnings'] {
  const fileRebuild = input.hasRebuildChanges
    ? {
        title: 'ファイルを再構築します',
        description: rebuildDescription(input.fileRebuildRoute)
      }
    : null;
  const slotDelete =
    input.variantsToDelete.length > 0
      ? {
          title: `スロット ${input.variantsToDelete.length} 件を削除します`,
          description: '関連するブックマーク・タグの紐付けも削除されます。',
          labels: input.variantsToDelete.map((v) => v.label ?? `スロット #${v.contentId}`)
        }
      : null;
  return { showWarnings: fileRebuild !== null || slotDelete !== null, fileRebuild, slotDelete };
}

function buildVariants(input: EditConfirmViewInput): EditConfirmView['variants'] {
  const items = input.variantDiffs;
  if (items.length === 0) return null;
  const fresh = input.newVariantsCount > 0 ? ` ・ 新規 ${input.newVariantsCount}` : '';
  return { caption: `${items.length} 件${fresh}`, items };
}

function buildOthers(input: EditConfirmViewInput): string[] {
  return [
    input.hasSlotLabelChanges ? 'スロットのラベルを変更' : null,
    input.hasVariantMetaChanges ? 'バリアントの情報を変更' : null
  ].filter((t): t is string => t !== null);
}

/** 変更確認モーダルの表示モデル。差分を画面の構造（節・行・警告・確定ボタン）へ並べ替える純粋関数 */
export function buildEditConfirmView(
  input: EditConfirmViewInput,
  thumb: { before: string | null; after: string | null }
): EditConfirmView {
  const rows = buildRows(input, thumb);
  return {
    summary: buildSummary(input, rows.length),
    warnings: buildWarnings(input),
    rows,
    tags: { added: input.tagsAdded, removed: input.tagsRemoved },
    creators: { added: input.creatorsAdded, removed: input.creatorsRemoved },
    articles: input.articleChanges ?? null,
    relations: input.relationRows ?? [],
    variants: buildVariants(input),
    others: buildOthers(input),
    confirm: input.hasDestructiveChanges
      ? { variant: 'destructive', label: '削除して更新する' }
      : { variant: 'default', label: '更新する' }
  };
}
