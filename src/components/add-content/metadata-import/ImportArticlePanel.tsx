// 取り込みダイアログの「記事プレビュー」パネル。上から 束の切替チップ → 警告 → 本文プレビュー。
// 状態は持たず、useCollectedFilesDialogParts の `article`（束の選択と集計）をそのまま描く。

import type { CollectedDialogFileSet } from '../../../utils/collected/collectedTypes';
import { CollectedArticlePreview } from '../../content-article/CollectedArticlePreview';
import { ArticleDropWarning } from './ArticleDropWarning';
import { ArticleFileSetChips } from './ArticleFileSetChips';
import type { ArticleDropParts } from './useCollectedFilesDialogParts';

interface Props {
  body: string;
  sets: readonly CollectedDialogFileSet[];
  article: ArticleDropParts;
}

export function ImportArticlePanel({ body, sets, article }: Props) {
  return (
    <section className='flex flex-col gap-3' aria-label='記事プレビュー'>
      <ArticleFileSetChips
        rows={article.rows}
        tallies={article.tallies}
        setChecked={article.setChecked}
      />
      <ArticleDropWarning
        items={article.items}
        skipped={article.skipped}
        onJump={article.jumpToSet}
      />
      {/* 記事本文を取り込まないなら繋がる・繋がらないは無関係なので、印を付けない（rows を渡さない） */}
      <CollectedArticlePreview
        body={body}
        sets={sets}
        rows={article.skipped ? undefined : article.rows}
      />
    </section>
  );
}
