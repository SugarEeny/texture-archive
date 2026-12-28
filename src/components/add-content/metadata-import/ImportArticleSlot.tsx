// タブ版ダイアログの記事パネルの中身。追加ページ（束の状態がある）は切替チップ付きの ImportArticlePanel、
// それ以外は束を扱わない中立のプレビューだけ（編集ページはチップ・警告・印なし）。

import type { CollectedDialogFileSet } from '../../../utils/collected/collectedTypes';
import { CollectedArticlePreview } from '../../content-article/CollectedArticlePreview';
import { ImportArticlePanel } from './ImportArticlePanel';
import type { ArticleDropParts } from './useCollectedFilesDialogParts';

interface Props {
  body: string;
  /** 採録の束。undefined = 編集ページ（束を扱わない） */
  sets: readonly CollectedDialogFileSet[] | undefined;
  /** 束の選択と集計。束が無い採録・編集ページでは undefined */
  article: ArticleDropParts | undefined;
}

export function ImportArticleSlot({ body, sets, article }: Props) {
  if (article && sets) return <ImportArticlePanel body={body} sets={sets} article={article} />;
  return <CollectedArticlePreview body={body} sets={sets} neutralMissing={sets === undefined} />;
}
