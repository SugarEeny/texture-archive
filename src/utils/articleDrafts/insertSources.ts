import {
  formatPendingRef,
  type PendingRef
} from '../../../server/helpers/contentArticle/pendingRefs';
import {
  COLLECTED_REF_KINDS,
  type CollectedRefKind
} from '../../../server/helpers/contentArticle/collectedRefs';
import type { ContentDetail } from '../../types/ui';
import type { CollectedSlotFiles } from '../collected/collectedTypes';
import type { FileSlot } from '../fileUtils';
import { taRefModeFor } from '../markdown/resolveTaRef';
import { MAIN_FALLBACK_LABEL } from '../variantDisplay';

/**
 * 記事の挿入元 1 区画。追加ページ・編集ページのスロットをこの形に揃え、
 * ArticleInsertPanel は add / edit を知らない。slotKey は FileSlot.id（保存前の参照の鍵）
 */
export type InsertSection =
  | {
      kind: 'local';
      slotKey: string;
      label: string;
      /** 区画のチップに出す件数（手元のファイル数）。無ければ件数を出さない */
      count?: number;
      /** pages = zip / PDF の中を開く（画像系の作品形式）。files = ファイル単位（zip も丸ごと 1 行） */
      mode: 'pages' | 'files';
      files: File[];
    }
  | { kind: 'collected'; slotKey: string; label: string; count?: number; set: CollectedSlotFiles }
  | {
      kind: 'saved';
      slotKey: string;
      label: string;
      /** 区画のチップに出す件数（保存済みのファイル数） */
      count?: number;
      contentId: number;
      /** 本体でなければその作品の id（`ta:content/<id>/…`）。本体は undefined（`ta:page/N`） */
      refContentId?: number;
      contentTypeId: string;
      /** 渡せば取得しない（自作品） */
      content?: ContentDetail;
    };

/** 作品形式が未選択（''）のうちは中を開く側に倒す（画像・zip・PDF が主な入力のため） */
export function localModeFor(contentTypeId: string): 'pages' | 'files' {
  return taRefModeFor(contentTypeId) === 'files' ? 'files' : 'pages';
}

/** 記事の参照 `ta:<kind>/<n>` にできる束の種類だけ（text などは挿入元にしない） */
export function collectedRefKindOf(kind: string): CollectedRefKind | null {
  return (COLLECTED_REF_KINDS as readonly string[]).includes(kind)
    ? (kind as CollectedRefKind)
    : null;
}

/** 記事など、ページもファイルも持たず参照にできない作品形式（未選択 '' は中を開く側に倒すので含めない） */
const isUnreferable = (contentTypeId: string): boolean =>
  contentTypeId !== '' && taRefModeFor(contentTypeId) === 'none';

/** タブ行の名前（slotId → 画面に出す名前）。区画名はこれを引いて、タブ行と必ず同じにする */
export type SlotLabelOf = (slotId: string) => string | undefined;

/** タブ行の対応に無いスロットだけ、自分のラベルで名乗る */
function slotNamer(labelOf?: SlotLabelOf) {
  return (id: string, type: 'main' | 'variant', label: string | null | undefined): string =>
    labelOf?.(id) ?? (label?.trim() || (type === 'main' ? MAIN_FALLBACK_LABEL : '差分'));
}

/** 束の区画。参照にできない種類（text など）は null（見出しだけの空の区画を作らない） */
function collectedSection(slot: FileSlot, label: string): InsertSection | null {
  const set = slot.collectedFiles;
  if (!set || !collectedRefKindOf(set.kind)) return null;
  return { kind: 'collected', slotKey: slot.id, label, count: set.fileCount, set };
}

/** 追加ページ。pageContentTypeId は、スロット側が未選択のときの作品形式 */
export function buildAddInsertSources(
  fileSlots: readonly FileSlot[],
  pageContentTypeId: string,
  labelOf?: SlotLabelOf
): InsertSection[] {
  const out: InsertSection[] = [];
  const nameOf = slotNamer(labelOf);
  for (const s of fileSlots) {
    const label = nameOf(s.id, s.type, s.label);
    if (s.collectedFiles) {
      const section = collectedSection(s, label);
      if (section) out.push(section);
    } else if (s.files.length > 0) {
      const ct = s.contentTypeId || pageContentTypeId;
      if (isUnreferable(ct)) continue;
      const mode = localModeFor(ct);
      out.push({
        kind: 'local',
        slotKey: s.id,
        label,
        count: s.files.length,
        mode,
        files: s.files
      });
    }
  }
  return out;
}

/** 編集ページの保存済みスロット（ExistingEditSlot の必要な部分。Shell の型は緩いのでここで構造的に受ける） */
export interface EditSlotLike {
  id: string;
  kind: string;
  label?: string | null;
  files?: readonly unknown[];
  markedForDeletion?: boolean;
  contentTypeId?: string | null;
  contentId?: number | null;
}

interface EditInsertInput {
  /** 開いている記事の作品。本体とは限らない（子を開いていれば `parentContent` が本体） */
  content: ContentDetail;
  existingSlots: readonly EditSlotLike[];
  /** 新しく足すファイル（`allNewFileSlots`）。追記・新しい差分とも id が slotKey */
  newFileSlots: readonly FileSlot[];
  /** タブ行の名前。無ければ各スロットのラベル */
  labelOf?: SlotLabelOf;
}

/**
 * 編集ページ。保存済みのスロット（ページ・ファイル）+ これから足すファイルを区画に分ける。
 * 追記は保存済みの区画の直後に「追加するファイル」として並べる
 */
export function buildEditInsertSources({
  content,
  existingSlots,
  newFileSlots,
  labelOf
}: EditInsertInput): InsertSection[] {
  const out: InsertSection[] = [];
  const mainId = content.parentContent?.id ?? content.id;
  const newById = new Map(newFileSlots.map((s) => [s.id, s]));
  const nameOf = slotNamer(labelOf);
  const pushLocal = (slot: FileSlot | undefined, ct: string, label: string) => {
    if (slot && slot.files.length > 0) {
      out.push({
        kind: 'local',
        slotKey: slot.id,
        label,
        count: slot.files.length,
        mode: localModeFor(ct),
        files: slot.files
      });
    }
  };
  for (const s of existingSlots) {
    const isMain = s.kind === 'existing-main';
    const label = nameOf(s.id, isMain ? 'main' : 'variant', s.label);
    if (s.markedForDeletion) {
      newById.delete(s.id);
      continue;
    }
    const ct = isMain ? content.contentTypeId : (s.contentTypeId ?? '');
    // 記事など、ページもファイルも持たない作品は参照できないので区画にしない
    if (isUnreferable(ct)) {
      newById.delete(s.id);
      continue;
    }
    const savedId = isMain ? content.id : (s.contentId ?? content.id);
    const hasSaved = (s.files?.length ?? 0) > 0;
    if (hasSaved) {
      out.push({
        kind: 'saved',
        slotKey: s.id,
        label,
        count: savedCount(content, savedId, ct, s.files?.length ?? 0),
        contentId: savedId,
        refContentId: savedId === mainId ? undefined : savedId,
        contentTypeId: ct,
        content: savedId === content.id ? content : undefined
      });
    }
    pushLocal(newById.get(s.id), ct, hasSaved ? `${label} · 追加するファイル` : label);
    newById.delete(s.id);
  }
  for (const s of newById.values()) {
    const label = nameOf(s.id, s.type, s.label);
    const collected = s.collectedFiles ? collectedSection(s, label) : null;
    if (collected) out.push(collected);
    else if (!s.collectedFiles && !isUnreferable(s.contentTypeId))
      pushLocal(s, s.contentTypeId, label);
  }
  return out;
}

/**
 * 保存済みの区画の件数。ページで引く形式は中のページ数（cbz 1 本でも 42 ページ）、
 * それ以外はファイル数。ページ数は作品詳細と家族の一覧（variantGroup）が持つ
 */
function savedCount(content: ContentDetail, savedId: number, ct: string, files: number): number {
  if (taRefModeFor(ct) !== 'pages') return files;
  if (savedId === content.id) return content.totalPages;
  return content.variantGroup.find((m) => m.id === savedId)?.totalPages ?? files;
}

/** 括弧や改行は Markdown の alt を壊すので落とす（buildTaImageMarkdown と同じ規則） */
function cleanAlt(alt: string): string {
  return alt.replace(/[\]\r\n]/g, '');
}

/** 保存前のファイルの参照を `![alt](ta:pending/…)` にする。alt にはファイル名を入れる */
export function pendingSnippet(ref: PendingRef, alt: string): string {
  return `![${cleanAlt(alt)}](${formatPendingRef(ref)})`;
}

/** 束（採録の作品ファイル）の position 番目（1 始まり）を既存の `ta:<kind>/<n>` で挿す */
export function collectedSnippet(kind: CollectedRefKind, position: number, alt: string) {
  return `![${cleanAlt(alt)}](ta:${kind}/${position})`;
}
