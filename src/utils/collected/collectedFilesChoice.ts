// 取り込みダイアログ / 追加ページの「どの束を取り込み、どれを本体にするか」の純関数。
// effect 無しの「導出 + 上書き」: `deriveFilesChoice` が既定を作り、`resolveFilesChoice` が
// 人の上書き（null = 触っていない）を当てて最終の行と取り込み計画を返す。

import type {
  CollectedFileSetGroup,
  CollectedFileSetGroupDetail
} from '../../../server/helpers/inbox/collectedDtoTypes';
import type { CollectedFileKind } from '../../../server/helpers/inbox/files/collectedFilesSchema';
import { DEFAULT_MAIN_KIND_ORDER } from './collectedFileKindOrder';
import { pickMain, resolveMain, resolveMainIsArticle } from './collectedMainChoice';
import {
  COLLECTED_FILE_KIND_VARIANT_OPTIONS,
  variantContentTypeFor,
  variantContentTypeForExts
} from './collectedFileKinds';
import { dedupExtensions } from '../fileSlotContent';
import type {
  CollectedDialogFileSet,
  FilesChoiceOverrides,
  FilesImportPlan
} from './collectedTypes';

/** 設定の差分の作品形式の既定（種類ごと。他の kind は固定） */
export interface VariantDefaults {
  images: string;
  audio: string;
}

/** 取り込みダイアログへ外から渡す、束の選び方の環境（設定の優先順・差分の既定・既存の差分の数） */
export interface CollectedFilesEnv {
  kindOrder: readonly CollectedFileKind[];
  variantDefaults: VariantDefaults;
  existingVariantCount: number;
}

/** 設定を読み始める前（P5-6b 前）の既定。設定の出荷時デフォルトと同じ */
export const DEFAULT_COLLECTED_FILES_ENV: CollectedFilesEnv = {
  kindOrder: DEFAULT_MAIN_KIND_ORDER,
  variantDefaults: { images: 'cg', audio: 'voice' },
  existingVariantCount: 0
};

export interface DeriveFilesChoiceInput {
  sets: CollectedDialogFileSet[];
  /** メインに手元のファイルがある（束は本体になれず、チェックは全部 OFF） */
  mainHasLocalFiles: boolean;
  /** 現在の作品形式（採録の workFormat が解決したものか、人が選んだもの）。空 = 未定 */
  effectiveContentTypeId: string;
  kindOrder: readonly CollectedFileKind[];
  variantDefaults: VariantDefaults;
  /** 既に作品にある差分の数（「差分 N」の N の起点） */
  existingVariantCount: number;
  /** 記事本文の状況。available = 採録に記事本文がある / checked = そのカードのチェック。省略 = 記事本文なし */
  article?: { available: boolean; checked: boolean };
}

/** 記事本文を本体にする行の状態（D1-5: チェックはカードを映すだけ） */
export interface ArticleMainState {
  available: boolean;
  checked: boolean;
  /** 本体に選べる（記事本文があり・カードにチェックがあり・メインに手元のファイルが無い） */
  selectable: boolean;
  /** 選べない理由。選べるとき・記事本文が無いときは null */
  disabledReason: 'unchecked' | 'localFiles' | null;
  /** 既定で本体になる（selectable かつ作品形式が記事） */
  defaultMain: boolean;
}

export interface FilesChoiceRow {
  setId: number;
  kind: CollectedFileKind;
  fileCount: number;
  totalBytes: number;
  status: CollectedDialogFileSet['status'];
  defaultChecked: boolean;
  /** チェック・本体にできる（ready だけ） */
  canBeMain: boolean;
  /** 受信中・取り込み済みの注記。無ければ null */
  note: string | null;
  /** 差分の作品形式の候補（その kind に合うものだけ） */
  variantOptions: readonly string[];
  /** 差分になるときの既定の作品形式（必ず候補のどれか） */
  variantDefault: string;
  /** 本体が記事本文のときの差分の既定（作品形式を 'article' とみなして求める） */
  variantDefaultWhenArticleMain: string;
  /** 候補が 2 つ以上のときだけセレクトを出す */
  showVariantSelect: boolean;
}

export interface DerivedFilesChoice {
  rows: FilesChoiceRow[];
  defaultMainSetId: number | null;
  /** 作品形式に合う束が無いので優先順で選んだ */
  mainKindMismatch: boolean;
  mainHasLocalFiles: boolean;
  effectiveContentTypeId: string;
  kindOrder: readonly CollectedFileKind[];
  existingVariantCount: number;
  article: ArticleMainState;
}

export interface ResolvedFilesChoiceRow extends FilesChoiceRow {
  checked: boolean;
  isMain: boolean;
  /** 差分になる行の作品形式（上書き or 既定） */
  variantContentType: string;
  /** 差分になる行の「差分 N」の N。本体・差分でない行は null */
  variantNumber: number | null;
}

export interface ResolvedFilesChoice {
  rows: ResolvedFilesChoiceRow[];
  checkedCount: number;
  mainSetId: number | null;
  mainKindMismatch: boolean;
  /** 本体が記事本文（mainSetId は null、plan.main も null） */
  mainIsArticle: boolean;
  /** 手元のファイルがあるのに束が本体になる（取り込むと手元のファイルが外れる）。部品が注記を出す */
  replacesLocalFiles: boolean;
  plan: FilesImportPlan;
}

const NOTES: Record<'receiving' | 'imported', string> = {
  receiving: '受信中は取り込めません。揃うと選べます',
  imported: '取り込み済みです'
};

/** 差分の既定の作品形式。ファイル名が分かる束は、その拡張子（psd / clip）も踏まえる */
function variantDefaultOf(
  set: CollectedDialogFileSet,
  input: DeriveFilesChoiceInput,
  mainContentTypeId: string
): string {
  const base = variantContentTypeFor(set.kind, mainContentTypeId, input.variantDefaults);
  return set.fileNames
    ? variantContentTypeForExts(set.kind, base, dedupExtensions([...set.fileNames]))
    : base;
}

function toRow(set: CollectedDialogFileSet, input: DeriveFilesChoiceInput): FilesChoiceRow {
  const ready = set.status === 'ready';
  const variantOptions = COLLECTED_FILE_KIND_VARIANT_OPTIONS[set.kind];
  return {
    setId: set.setId,
    kind: set.kind,
    fileCount: set.fileCount,
    totalBytes: set.totalBytes,
    status: set.status,
    defaultChecked: ready && !input.mainHasLocalFiles,
    canBeMain: ready,
    note: ready ? null : NOTES[set.status as 'receiving' | 'imported'],
    variantOptions,
    variantDefault: variantDefaultOf(set, input, input.effectiveContentTypeId),
    variantDefaultWhenArticleMain: variantDefaultOf(set, input, 'article'),
    showVariantSelect: variantOptions.length > 1
  };
}

function deriveArticleState(input: DeriveFilesChoiceInput): ArticleMainState {
  const { available = false, checked = false } = input.article ?? {};
  const disabledReason = !available
    ? null
    : input.mainHasLocalFiles
      ? 'localFiles'
      : !checked
        ? 'unchecked'
        : null;
  const selectable = available && disabledReason === null;
  return {
    available,
    checked,
    selectable,
    disabledReason,
    defaultMain: selectable && input.effectiveContentTypeId === 'article'
  };
}

/** 既定（上書き無し）の行・本体を導く */
export function deriveFilesChoice(input: DeriveFilesChoiceInput): DerivedFilesChoice {
  const rows = input.sets.map((set) => toRow(set, input));
  const article = deriveArticleState(input);
  const { setId, mismatch } = pickMain(
    rows.filter((r) => r.defaultChecked),
    input.effectiveContentTypeId,
    input.kindOrder,
    input.mainHasLocalFiles
  );
  return {
    rows,
    defaultMainSetId: setId,
    mainKindMismatch: mismatch,
    mainHasLocalFiles: input.mainHasLocalFiles,
    effectiveContentTypeId: input.effectiveContentTypeId,
    kindOrder: input.kindOrder,
    existingVariantCount: input.existingVariantCount,
    article
  };
}

function variantTypeOf(
  row: FilesChoiceRow,
  overrides: FilesChoiceOverrides,
  mainIsArticle: boolean
): string {
  const chosen = overrides.variantContentType[row.setId];
  if (chosen && row.variantOptions.includes(chosen)) return chosen;
  return mainIsArticle ? row.variantDefaultWhenArticleMain : row.variantDefault;
}

/** 上書きを当てて最終の行・チェック数・取り込み計画を返す */
export function resolveFilesChoice(
  derived: DerivedFilesChoice,
  overrides: FilesChoiceOverrides
): ResolvedFilesChoice {
  // 手元のファイルがあるとき、本体に選んだ束は（明示的に外されない限り）チェック済みとして扱う
  const checkedOf = (row: FilesChoiceRow) =>
    row.canBeMain &&
    (overrides.checked[row.setId] ??
      (row.defaultChecked || (derived.mainHasLocalFiles && overrides.main === row.setId)));
  const mainIsArticle = resolveMainIsArticle(derived, overrides);
  // 記事本文が本体のとき束は本体にならず、全部が差分になる
  const main = mainIsArticle
    ? { setId: null, mismatch: false }
    : resolveMain(derived, overrides, checkedOf);
  let variantCount = derived.existingVariantCount;
  const rows = derived.rows.map((row): ResolvedFilesChoiceRow => {
    const checked = checkedOf(row);
    const isMain = row.setId === main.setId;
    const isVariant = checked && !isMain;
    return {
      ...row,
      checked,
      isMain,
      variantContentType: variantTypeOf(row, overrides, mainIsArticle),
      variantNumber: isVariant ? ++variantCount : null
    };
  });
  return {
    rows,
    checkedCount: rows.filter((r) => r.checked).length,
    mainSetId: main.setId,
    mainKindMismatch: main.mismatch,
    mainIsArticle,
    replacesLocalFiles: derived.mainHasLocalFiles && main.setId !== null,
    plan: {
      main: main.setId,
      variants: rows
        .filter((r) => r.variantNumber !== null)
        .map((r) => ({ setId: r.setId, kind: r.kind, contentTypeId: r.variantContentType }))
    }
  };
}

/** 群（詳細の `groups` / 一覧の `fileSetGroups`）から、kind ごと 1 つの束へ絞る。ready > receiving > imported */
export function buildCollectedDialogFileSets(
  collectedId: number,
  groups: readonly (CollectedFileSetGroup | CollectedFileSetGroupDetail)[]
): CollectedDialogFileSet[] {
  const sets: CollectedDialogFileSet[] = [];
  for (const { kind, complete, pending } of groups) {
    const picked =
      complete && !complete.imported
        ? { src: complete, status: 'ready' as const }
        : pending
          ? { src: pending, status: 'receiving' as const }
          : complete
            ? { src: complete, status: 'imported' as const }
            : null;
    if (!picked) continue;
    const { setId, fileCount, totalBytes } = picked.src;
    const fileNames = 'files' in picked.src ? picked.src.files.map((f) => f.name) : undefined;
    sets.push({
      collectedId,
      setId,
      kind,
      fileCount,
      totalBytes,
      status: picked.status,
      ...(fileNames ? { fileNames } : {})
    });
  }
  return sets;
}
