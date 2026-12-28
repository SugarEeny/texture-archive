// 取り込みダイアログの「作品ファイル」欄（束ごとのチェック・本体・差分の作品形式）とサムネイル候補
// の選択（'extension' / 'files'）の状態。
//
// **effect は使わない**。行・既定の本体・候補は毎レンダー `deriveFilesChoice` / `resolveFilesChoice`
// （collectedFilesChoice.ts）と `buildThumbnailCandidates` から導出し、人が触った分だけ
// override state（null / 空 = 未タッチ）で覚える。作品形式が変わって既定の本体が変わっても、
// 上書きは残ったまま（`resolveFilesChoice` が無効になった上書きを既定へ落とす）。

import { useState } from 'react';
import type { MetadataPatch } from '../../../utils/fileMetadata/applyMetadataImport';
import type {
  CollectedDialogFileSet,
  CollectedImportExtras,
  FilesChoiceOverrides
} from '../../../utils/collected/collectedTypes';
import {
  deriveFilesChoice,
  resolveFilesChoice,
  type ArticleMainState,
  type CollectedFilesEnv,
  type ResolvedFilesChoice
} from '../../../utils/collected/collectedFilesChoice';
import {
  applyThumbnailChoice,
  buildThumbnailCandidates,
  imagesPreviewUrlOf,
  type CollectedThumbnailCandidates,
  type ThumbnailSource
} from '../../../utils/collected/collectedFilesImport';

interface Params {
  /** 採録の束の一覧。無ければ（追加ページ以外・添えられていない）行もピックカードも出ない */
  sets: CollectedDialogFileSet[] | undefined;
  /**
   * 拡張の生のサムネイル URL（`metadata.thumbnailUrl`）。`toExtractedMetadata.ts` は拡張のサムネイルが
   * 無いとき、これを images の 1 枚目で埋めて返すので、値が一致するかでその埋め込みを検出し、
   * 「本当に拡張の実体があるか」だけを候補へ渡す
   */
  extensionThumbnailUrl: string | undefined;
  /** main スロットに手元ファイルがあるか（あれば既定は全部 OFF・本体なし） */
  mainHasLocalFiles: boolean;
  /** ダイアログ内でいま効いている作品形式（行で選んだ値、無ければフォームの現在値） */
  effectiveContentTypeId: string;
  env: CollectedFilesEnv;
  /** 記事本文の状況（available = 採録に記事本文がある / checked = そのカードのチェック）。省略 = 無し */
  article?: { available: boolean; checked: boolean };
}

export interface CollectedFilesChoiceResult {
  choice: ResolvedFilesChoice;
  /** 記事本文を本体にする行の状態（選べるか・理由） */
  articleState: ArticleMainState;
  /** images の束の 1 枚目（setId → URL）。行のサムネ用 */
  previewUrls: Record<number, string>;
  setChecked: (setId: number, checked: boolean) => void;
  setMain: (setId: number | 'none' | 'article') => void;
  setVariantContentType: (setId: number, contentTypeId: string) => void;
  /** 「すべて入れる / 外す」。全束のチェックを一括で上書きし、本体の上書きは解除する */
  setAllChecked: (next: boolean) => void;
  candidates: CollectedThumbnailCandidates;
  thumbnailSource: ThumbnailSource;
  setThumbnailSource: (source: ThumbnailSource) => void;
  /** 見出しプレビューに出す URL（選んだ候補を反映）。候補が無ければ null */
  thumbnailUrl: string | null;
  /** 確定時に CollectedImportExtras へ足す分。何も取り込まなければ importPlan は無い */
  extras: Pick<CollectedImportExtras, 'importPlan'> & {
    thumbnailSource: ThumbnailSource;
    /** 記事本文が本体（束があるときだけ true。束が無いページは従来の判定に任せる） */
    articleAsMain: boolean;
  };
}

const NO_OVERRIDES: FilesChoiceOverrides = { checked: {}, main: null, variantContentType: {} };

export function useCollectedFilesChoice({
  sets,
  extensionThumbnailUrl,
  mainHasLocalFiles,
  effectiveContentTypeId,
  env,
  article
}: Params): CollectedFilesChoiceResult {
  const [overrides, setOverrides] = useState<FilesChoiceOverrides>(NO_OVERRIDES);
  const [sourceOverride, setSourceOverride] = useState<ThumbnailSource | null>(null);

  const derived = deriveFilesChoice({
    sets: sets ?? [],
    mainHasLocalFiles,
    effectiveContentTypeId,
    article,
    ...env
  });
  const choice = resolveFilesChoice(derived, overrides);
  const plan = choice.checkedCount > 0 ? choice.plan : undefined;

  const filesPreviewUrl = imagesPreviewUrlOf(sets);
  const realExtensionThumbnailUrl =
    extensionThumbnailUrl !== undefined && extensionThumbnailUrl !== filesPreviewUrl
      ? extensionThumbnailUrl
      : undefined;
  const candidates = buildThumbnailCandidates({
    extensionThumbnailUrl: realExtensionThumbnailUrl,
    filesPreviewUrl
  });
  const thumbnailSource = sourceOverride ?? candidates.defaultSource ?? 'extension';
  const basePatch: MetadataPatch = { thumbnailUrl: extensionThumbnailUrl };
  const thumbnailUrl =
    applyThumbnailChoice(basePatch, thumbnailSource, filesPreviewUrl).thumbnailUrl ?? null;

  const imagesSet = sets?.find((s) => s.kind === 'images' && s.status === 'ready');
  return {
    choice,
    articleState: derived.article,
    previewUrls: imagesSet && filesPreviewUrl ? { [imagesSet.setId]: filesPreviewUrl } : {},
    setChecked: (setId, checked) =>
      setOverrides((o) => ({ ...o, checked: { ...o.checked, [setId]: checked } })),
    setMain: (main) => setOverrides((o) => ({ ...o, main })),
    setVariantContentType: (setId, contentTypeId) =>
      setOverrides((o) => ({
        ...o,
        variantContentType: { ...o.variantContentType, [setId]: contentTypeId }
      })),
    setAllChecked: (next) =>
      setOverrides((o) => ({
        ...o,
        main: null,
        checked: Object.fromEntries(derived.rows.map((r) => [r.setId, next]))
      })),
    candidates,
    thumbnailSource,
    setThumbnailSource: setSourceOverride,
    thumbnailUrl,
    extras: {
      importPlan: plan,
      articleAsMain: (sets?.length ?? 0) > 0 && choice.mainIsArticle,
      thumbnailSource
    }
  };
}
