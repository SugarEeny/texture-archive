import type { ExistingEditSlot, ContentSlotInput } from './types';

/**
 * 記事の子（contentTypeId='article'）は編集ページのファイルスロットに出さない。
 * 記事タブの下書きとして扱う（保存時にバリアント更新へ混ざらないようにするため）
 */
function isArticleChild(v: { contentTypeId: string }): boolean {
  return v.contentTypeId === 'article';
}

/** スロットに出さない記事の子の数。新規スロットの番号はこの分を飛ばさず数える */
export function countHiddenArticleChildren(content: ContentSlotInput): number {
  return content.childVariants.filter(isArticleChild).length;
}

/** content の main + childVariants（記事の子を除く）から編集用の初期スロット一覧を構築する */
export function buildInitialExistingSlots(content: ContentSlotInput): ExistingEditSlot[] {
  const main: ExistingEditSlot = {
    kind: 'existing-main',
    id: 'main',
    label: content.label ?? null,
    files: content.files,
    markedForDeletion: false
  };
  // variantNumber は記事の子を含む位置で振る（先に番号を付けてから記事を除く）
  const variants: ExistingEditSlot[] = content.childVariants
    .map((v, i) => ({ v, n: i + 1 }))
    .filter(({ v }) => !isArticleChild(v))
    .map(({ v, n }): ExistingEditSlot => ({
      kind: 'existing-variant',
      id: `variant_${v.id}`,
      contentId: v.id,
      variantNumber: n,
      label: v.label,
      files: v.files ?? [],
      markedForDeletion: false,
      contentTypeId: v.contentTypeId,
      maturityRatingId: v.maturityRatingId,
      score: v.score,
      creators: v.creators,
      tags: v.tags,
      thumbnailPreview: v.thumbnailUrl ?? undefined
    }));
  return [main, ...variants];
}

/** 対象 id のスロットにのみ patch を適用した新しい配列を返す */
export function patchSlot(
  slots: ExistingEditSlot[],
  slotId: string,
  patch: Partial<ExistingEditSlot>
): ExistingEditSlot[] {
  return slots.map((s) => (s.id === slotId ? { ...s, ...patch } : s));
}

// ---- サムネイル状態パッチ（file / pageRef / frameRef は排他。設定時に他をクリアする） ----

export function thumbnailPatchFromFile(
  file: File,
  preview: string,
  entryName?: string
): Partial<ExistingEditSlot> {
  return {
    thumbnailFile: file,
    thumbnailPreview: preview,
    thumbnailEntryName: entryName,
    thumbnailPageRef: undefined,
    thumbnailFrameRef: undefined
  };
}

export function thumbnailPatchFromPage(
  page: number,
  preview: string,
  entryName?: string
): Partial<ExistingEditSlot> {
  return {
    thumbnailFile: undefined,
    thumbnailPreview: preview,
    thumbnailEntryName: entryName,
    thumbnailPageRef: page,
    thumbnailFrameRef: undefined
  };
}

export function thumbnailPatchFromFrame(
  fileIndex: number,
  ms: number,
  preview: string
): Partial<ExistingEditSlot> {
  return {
    thumbnailFile: undefined,
    thumbnailPreview: preview,
    thumbnailEntryName: undefined,
    thumbnailPageRef: undefined,
    thumbnailFrameRef: { fileIndex, ms }
  };
}

export function clearedThumbnailPatch(): Partial<ExistingEditSlot> {
  return {
    thumbnailFile: null,
    thumbnailPreview: '',
    thumbnailEntryName: undefined,
    thumbnailPageRef: undefined,
    thumbnailFrameRef: undefined
  };
}

export function resetThumbnailPatch(
  originalPreview: string | undefined
): Partial<ExistingEditSlot> {
  return {
    thumbnailFile: undefined,
    thumbnailPreview: originalPreview,
    thumbnailEntryName: undefined,
    thumbnailPageRef: undefined,
    thumbnailFrameRef: undefined
  };
}

// ---- ファイルドロップ検証の準備 ----

export interface ExistingSlotDropInput {
  slot: ExistingEditSlot | undefined;
  /** 削除マーク済み fileIndex 一覧 */
  deleted: Set<number>;
  /** 未コミットの追加ファイル */
  pending: File[];
  /** ページ全体の contentTypeId（主スロットの検証に使用） */
  pageContentTypeId: string;
}

/**
 * validateFileDrop へ渡す合成スロットと検証用 contentTypeId を解決する。
 * - 合成スロット: 有効な既存ファイル（削除マーク除外）＋ 未コミット追加分
 * - 主スロットは常にページの contentTypeId（restrictToGroup 対象）。
 *   バリアントスロットは自身の保存済み形式で検証し、全削除後（再用途化）は制約なし('')。
 *   これにより追加ページの空バリアントスロットと同じ挙動になる。
 */
export function prepareExistingSlotDrop({
  slot,
  deleted,
  pending,
  pageContentTypeId
}: ExistingSlotDropInput): {
  syntheticSlot: { files: { name: string }[] };
  resolvedTypeId: string;
} {
  const validExisting = (slot?.files ?? [])
    .filter((f) => !deleted.has(f.fileIndex))
    .map((f) => ({ name: f.fileName ?? '' }));
  const pendingNames = pending.map((f) => ({ name: f.name }));
  const syntheticSlot = { files: [...validExisting, ...pendingNames] };
  const hasValidContent = validExisting.length > 0 || pendingNames.length > 0;

  const isMainSlot = slot?.kind === 'existing-main';
  const resolvedTypeId = isMainSlot
    ? pageContentTypeId
    : hasValidContent
      ? (slot?.contentTypeId ?? '')
      : '';

  return { syntheticSlot, resolvedTypeId };
}
