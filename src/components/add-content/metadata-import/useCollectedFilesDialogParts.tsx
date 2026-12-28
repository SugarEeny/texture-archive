// 取り込みダイアログへ採録の作品ファイル（承認済みデザイン 1-A）を差し込む部品の組み立て。
// MetadataImportContent（props が既に多い）を太らせないよう、状態（useCollectedFilesChoice）から
// 「そのまま入る」の束の欄・サムネイルの候補カード・一括操作・件数・見出しのサムネ・確定の extras を
// ここで作って返す。採録に作品ファイルが無ければ（追加ページ以外・添えられていない）どれも
// 従来どおりの値になる。

import { useMemo, type ReactNode } from 'react';
import { useCollectedFilesChoice } from './useCollectedFilesChoice';
import { CollectedFileSetList } from './CollectedFileSetList';
import { ThumbnailPickCard } from './ThumbnailPickCard';
import { ArticleDropWarning } from './ArticleDropWarning';
import { buildArticleDropView, type ArticleDropView } from './buildArticleDropView';
import type { CollectedRef } from '../../../../server/helpers/contentArticle/collectedRefs';
import type { ResolvedFilesChoiceRow } from '../../../utils/collected/collectedFilesChoice';
import { countArticleRefs } from '../../../utils/collected/countArticleRefs';
import { toThumbnailPickOptions } from '../../../utils/collected/collectedFilesImport';
import type { CollectedFilesEnv } from '../../../utils/collected/collectedFilesChoice';
import type {
  CollectedDialogContext,
  CollectedImportExtras
} from '../../../utils/collected/collectedTypes';

interface Params {
  collected: CollectedDialogContext | undefined;
  /** 拡張のサムネイル（metadata.thumbnailUrl） */
  extensionThumbnailUrl: string | undefined;
  /** メインスロットに手元ファイルがあるか（あれば束は既定 OFF・本体なし） */
  hasMainFiles: boolean;
  /** いま効いている作品形式（行で選んだ値 ?? フォームの現在値） */
  effectiveContentTypeId: string;
  env: CollectedFilesEnv;
  /** 既存の「すべて入れる / 外す」 */
  toggleAllCards: (next: boolean) => void;
  /** 記事本文の採録の参照の列挙（useImportDialogState が 1 回だけ作ったもの） */
  articleRefs: readonly CollectedRef[];
  /** 記事本文のカードにチェックが入っているか */
  articleBodyChecked: boolean;
  /** 記事本文（metadata.articleBody）。あれば本体の選択肢に「記事本文」の行を出す */
  articleBody?: string;
  /** 「<種類>の束へ」の移動先。タブ版ではタブ移動つき。省略はスクロール + フォーカスだけ */
  onJumpToSet?: (setId: number) => void;
}

/** 束の行の位置へ移る: 行を見える所へ寄せ、行のチェックボックスへフォーカスする */
export function jumpToSet(setId: number): void {
  const row = document.getElementById(`collected-file-set-${setId}`);
  if (!row) return;
  row.scrollIntoView({ block: 'nearest' });
  row.querySelector<HTMLElement>('[role="checkbox"]')?.focus();
}

/** 記事の参照の繋がり方。後段（チップ・タブ）が同じ状態を使う */
export interface ArticleDropParts extends ArticleDropView {
  rows: readonly ResolvedFilesChoiceRow[];
  setChecked: (setId: number, checked: boolean) => void;
  jumpToSet: (setId: number) => void;
}

export interface CollectedFilesDialogParts {
  filesRow?: { node: ReactNode; checkedCount: number };
  /** 記事本文カードの直下の警告。参照が無い・束が無いときは undefined */
  articleWarning?: ReactNode;
  article?: ArticleDropParts;
  thumbnailPick?: ReactNode;
  onToggleAll: (next: boolean) => void;
  /** フッターの「N 項目を取り込む」に足す数（チェックした束の数） */
  extraReadyCount: number;
  /** 見出しのサムネ。作品ファイルがあれば選んだ候補、無ければ拡張のサムネイル */
  headThumbnailUrl: string | null;
  /** 確定の extras に足す分（作品ファイルが無ければ空） */
  extras: Pick<CollectedImportExtras, 'importPlan' | 'thumbnailSource' | 'articleAsMain'>;
}

export function useCollectedFilesDialogParts({
  collected,
  extensionThumbnailUrl,
  hasMainFiles,
  effectiveContentTypeId,
  env,
  toggleAllCards,
  articleRefs,
  articleBodyChecked,
  articleBody,
  onJumpToSet
}: Params): CollectedFilesDialogParts {
  const sets = collected?.fileSets;
  const files = useCollectedFilesChoice({
    sets,
    extensionThumbnailUrl,
    mainHasLocalFiles: hasMainFiles,
    effectiveContentTypeId,
    env,
    article: { available: Boolean(articleBody), checked: articleBodyChecked }
  });

  const jump = onJumpToSet ?? jumpToSet;
  const rows = files.choice.rows;
  const articleView = useMemo(
    () => buildArticleDropView(articleRefs, rows, articleBodyChecked),
    [articleRefs, rows, articleBodyChecked]
  );

  if (!sets || sets.length === 0) {
    return {
      onToggleAll: toggleAllCards,
      extraReadyCount: 0,
      headThumbnailUrl: extensionThumbnailUrl ?? null,
      extras: {}
    };
  }

  const options = toThumbnailPickOptions(
    files.candidates.candidates,
    sets.find((s) => s.kind === 'images' && s.status === 'ready')
  );
  return {
    filesRow: {
      node: (
        <CollectedFileSetList
          choice={files.choice}
          previewUrls={files.previewUrls}
          articleRowInfo={articleView.rowInfo}
          articleMain={
            articleBody
              ? {
                  charCount: Array.from(articleBody).length,
                  refCounts: countArticleRefs(articleRefs, sets),
                  state: files.articleState
                }
              : undefined
          }
          onCheckedChange={files.setChecked}
          onMainChange={files.setMain}
          onVariantContentTypeChange={files.setVariantContentType}
        />
      ),
      checkedCount: files.choice.checkedCount
    },
    articleWarning:
      articleRefs.length > 0 ? (
        <ArticleDropWarning items={articleView.items} skipped={articleView.skipped} onJump={jump} />
      ) : undefined,
    article: { ...articleView, rows, setChecked: files.setChecked, jumpToSet: jump },
    thumbnailPick:
      options.length > 0 ? (
        <ThumbnailPickCard
          options={options}
          value={files.thumbnailSource}
          onChange={files.setThumbnailSource}
        />
      ) : undefined,
    // 「すべて入れる / 外す」に束の行も連動させる
    onToggleAll: (next) => {
      toggleAllCards(next);
      files.setAllChecked(next);
    },
    extraReadyCount: files.choice.checkedCount,
    headThumbnailUrl: files.thumbnailUrl,
    extras: files.extras
  };
}
