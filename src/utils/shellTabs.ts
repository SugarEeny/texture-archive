import { isDraftDirty, type ArticleDraft } from './articleDrafts/articleDraftSummary';
import { MAIN_FALLBACK_LABEL, variantFallbackLabel } from './variantDisplay';

/** 追加 / 編集画面の全幅タブ行のタブ 1 枚を指す鍵 */
export type ShellTabId = { kind: 'slot'; slotId: string } | { kind: 'article'; key: string };

export interface ShellTab {
  /** React の key。slot:<id> / article:<key> */
  key: string;
  id: ShellTabId;
  /** 記事はアイコンで見分ける */
  type: 'main' | 'variant' | 'article';
  /** 画面に出す名前。ラベルが空なら main / variantN */
  label: string;
  /** ラベル入力の placeholder（main / variantN） */
  placeholder: string;
  /** ラベルが保存済みから変わった（編集ページのみ。警告色 + リセット） */
  modified: boolean;
  /** このタブの中身に未保存の変更がある（選択していないタブの点） */
  unsaved: boolean;
  /** × を出すか。本体は false */
  removable: boolean;
  /** ラベルをその場で編集できるか。本文を読み込む前の既存の記事は false（読み込み前は反映先が無い） */
  labelEditable: boolean;
  /** 保存済みで、保存すると削除される予約（タブは残して取り消せる）。新規は × でタブごと消える */
  pendingRemoval: boolean;
  /**
   * 「本体にする」の対象になる作品 id。保存済みのバリアントと記事の子（どちらも削除予約でない）だけ。
   * 本体・新規・追加ページでは常に null
   */
  promoteContentId: number | null;
}

/** 番号を振る前のタブ */
interface Draftee extends Omit<ShellTab, 'label' | 'placeholder'> {
  rawLabel: string;
}

/**
 * 記事の下書きのタブに要る分だけ。一覧側の Context（打鍵で変わらない要約）から作れるように、
 * form を持たない形にしてある
 */
export interface ShellDraftSource {
  key: string;
  target: 'main' | 'child';
  /** null = 新規 */
  articleId: number | null;
  removed: boolean;
  label: string;
  dirty: boolean;
  /** 本文を読み込み済みか。省略は読み込み済み */
  loaded?: boolean;
}

export interface ShellDraftsInput {
  drafts: readonly (ArticleDraft | ShellDraftSource)[];
}

function toSource(d: ArticleDraft | ShellDraftSource): ShellDraftSource {
  if ('dirty' in d) return d;
  return {
    key: d.key,
    target: d.target,
    articleId: d.articleId,
    removed: d.removed,
    label: d.form ? d.form.title : d.summary.label,
    dirty: isDraftDirty(d),
    loaded: d.articleId === null || d.form !== null
  };
}

function slotId(id: string): ShellTabId {
  return { kind: 'slot', slotId: id };
}

function articleItem(d: ShellDraftSource): Draftee {
  return {
    key: `article:${d.key}`,
    id: { kind: 'article', key: d.key },
    type: 'article',
    rawLabel: d.label,
    pendingRemoval: d.removed,
    modified: false,
    unsaved: d.dirty,
    removable: true,
    labelEditable: d.loaded ?? true,
    promoteContentId: d.articleId !== null && !d.removed ? d.articleId : null
  };
}

function mainItem(id: string, rawLabel: string, unsaved: boolean, modified: boolean): Draftee {
  return {
    key: `slot:${id}`,
    id: slotId(id),
    type: 'main',
    rawLabel,
    pendingRemoval: false,
    modified,
    unsaved,
    removable: false,
    labelEditable: true,
    promoteContentId: null
  };
}

function variantItem(
  id: string,
  rawLabel: string,
  flags: { unsaved: boolean; modified: boolean; pendingRemoval: boolean },
  contentId: number | null = null
): Draftee {
  return {
    key: `slot:${id}`,
    id: slotId(id),
    type: 'variant',
    rawLabel,
    removable: true,
    labelEditable: true,
    promoteContentId: contentId !== null && !flags.pendingRemoval ? contentId : null,
    ...flags
  };
}

/** 本体以外を並び順に数え、番号の無い名前に main / variantN を付ける（削除予定のタブも番号を使う） */
function finalize(items: readonly Draftee[]): ShellTab[] {
  let n = 0;
  const tabs: ShellTab[] = [];
  for (const { rawLabel, ...rest } of items) {
    const placeholder = rest.type === 'main' ? MAIN_FALLBACK_LABEL : variantFallbackLabel(++n);
    tabs.push({ ...rest, label: rawLabel || placeholder, placeholder });
  }
  return tabs;
}

function newDrafts(input: readonly (ArticleDraft | ShellDraftSource)[]): ShellDraftSource[] {
  return input
    .map(toSource)
    .filter((d) => d.target === 'child' && d.articleId === null && !d.removed);
}

export interface AddShellTabsInput extends ShellDraftsInput {
  fileSlots: readonly {
    id: string;
    type: 'main' | 'variant';
    label: string;
    files: File[];
    collectedFiles?: unknown;
  }[];
}

function slotHasContent(s: AddShellTabsInput['fileSlots'][number]): boolean {
  return s.files.length > 0 || !!s.collectedFiles;
}

/** 追加ページ: main → 新規のスロットと記事を作成順 */
export function buildAddShellTabs(input: AddShellTabsInput): ShellTab[] {
  const slots = input.fileSlots.map((s) =>
    s.type === 'main'
      ? mainItem(s.id, s.label, slotHasContent(s), false)
      : variantItem(s.id, s.label, {
          unsaved: slotHasContent(s),
          modified: false,
          pendingRemoval: false
        })
  );
  const main = slots.filter((d) => d.type === 'main');
  const rest = [
    ...slots.filter((d) => d.type !== 'main'),
    ...newDrafts(input.drafts).map(articleItem)
  ];
  return finalize([...main, ...rest]);
}

export interface EditShellTabsInput extends ShellDraftsInput {
  existingSlots: readonly {
    id: string;
    kind: 'existing-main' | 'existing-variant';
    contentId?: number;
    label: string | null;
    markedForDeletion: boolean;
  }[];
  newVariantSlots: readonly { id: string; label: string }[];
  newFilesPerSlot: Readonly<Record<string, readonly File[] | undefined>>;
  deletedExistingFilesPerSlot: Readonly<Record<string, ReadonlySet<number> | undefined>>;
  /** useEditFileSlots の isSlotLabelModified */
  isSlotLabelModified: (slotId: string) => boolean;
}

/** 既存スロットの中身の変更（EditSlotTabs の isFileModified と同じ判定。ラベルは含めない） */
function existingSlotUnsaved(input: EditShellTabsInput, id: string): boolean {
  return (
    (input.newFilesPerSlot[id]?.length ?? 0) > 0 ||
    (input.deletedExistingFilesPerSlot[id]?.size ?? 0) > 0
  );
}

function existingItems(input: EditShellTabsInput): Draftee[] {
  const byId = (a: { id: number }, b: { id: number }) => a.id - b.id;
  const variants = input.existingSlots
    .filter((s) => s.kind === 'existing-variant')
    .map((s) => ({
      id: s.contentId ?? 0,
      item: variantItem(
        s.id,
        s.label ?? '',
        {
          unsaved: existingSlotUnsaved(input, s.id),
          modified: input.isSlotLabelModified(s.id),
          pendingRemoval: s.markedForDeletion
        },
        s.contentId ?? null
      )
    }));
  const children = input.drafts
    .map(toSource)
    .filter((d) => d.target === 'child' && d.articleId !== null)
    .map((d) => ({ id: d.articleId ?? 0, item: articleItem(d) }));
  return [...variants, ...children].sort(byId).map((x) => x.item);
}

/** 編集ページ: main → 既存のバリアントと記事の子を id 昇順 → 新規を作成順 */
export function buildEditShellTabs(input: EditShellTabsInput): ShellTab[] {
  const main = input.existingSlots.find((s) => s.kind === 'existing-main');
  const mainItems = main
    ? [
        mainItem(
          main.id,
          main.label ?? '',
          existingSlotUnsaved(input, main.id),
          input.isSlotLabelModified(main.id)
        )
      ]
    : [];
  const added = [
    ...input.newVariantSlots.map((s) =>
      variantItem(s.id, s.label, { unsaved: true, modified: false, pendingRemoval: false })
    ),
    ...newDrafts(input.drafts).map(articleItem)
  ];
  return finalize([...mainItems, ...existingItems(input), ...added]);
}
