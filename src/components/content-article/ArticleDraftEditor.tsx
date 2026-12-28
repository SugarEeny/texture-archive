import { useArticleDraftsList } from '../../contexts/ArticleDraftsContext';
import { useArticleDraftBody } from '../../hooks/articleDrafts/useArticleDraftBody';
import type { TaResolveContext } from '../../utils/markdown/resolveTaRef';
import { Button } from '../ui/button';
import { ArticleDraftBodyPane } from './ArticleDraftBodyPane';
import type { CollectedRefPreviewValue } from './collectedRefPreviewContext';
import type { PendingRefPreviewValue } from './pendingRefPreviewContext';

const NOTE = 'text-sm text-muted-foreground';

/**
 * 右パネル全体のエディタ（案 B）。選択中の下書きの入力欄だけを描く
 * （記事の追加・選択・題名・削除は全幅のタブ行が担う）。
 * 既存記事は選んだ時に 1 件ずつ取得する。削除予定の下書きは編集させず、取り消しを出す。
 * contentId は編集ページだけ（追加ページの下書きは全て読み込み済みなので取得は起きない）
 */
export function ArticleDraftEditor({
  contentId,
  ctx,
  lookup,
  collectedView,
  hideSourceFields
}: {
  contentId?: number;
  ctx: TaResolveContext;
  lookup?: PendingRefPreviewValue['lookup'];
  /** 採録の参照を描くための束・行（追加ページ）。編集ページは neutralMissing だけを渡す */
  collectedView?: CollectedRefPreviewValue | null;
  /** 元 URL・公開日時の欄を出さない（本体の記事） */
  hideSourceFields?: boolean;
}) {
  const { items, activeKey, actions } = useArticleDraftsList();
  const { status, retry } = useArticleDraftBody(contentId);
  const active = items.find((i) => i.key === activeKey);
  const handleUndo = () => active && actions.undoRemove(active.key);

  let body;
  if (!active) body = <p className={`${NOTE} py-8 text-center`}>記事を選ぶと編集できます</p>;
  else if (active.removed) {
    body = (
      <div className='flex flex-col items-center gap-2 py-8 text-center'>
        <p className={NOTE}>この記事は保存すると削除されます</p>
        <Button variant='outline' size='sm' onClick={handleUndo}>
          取り消し
        </Button>
      </div>
    );
  } else if (status === 'loading')
    body = <p className={`${NOTE} py-8 text-center`}>読み込み中...</p>;
  else if (status === 'failed') {
    body = (
      <div className='flex flex-col items-center gap-2 py-8 text-center'>
        <p className={NOTE}>記事を取得できませんでした</p>
        <Button variant='outline' size='sm' onClick={retry}>
          再試行
        </Button>
      </div>
    );
  } else {
    body = (
      <ArticleDraftBodyPane
        ctx={ctx}
        lookup={lookup}
        collectedView={collectedView}
        hideSourceFields={hideSourceFields}
      />
    );
  }

  return <div className='flex min-h-0 flex-col gap-3'>{body}</div>;
}
