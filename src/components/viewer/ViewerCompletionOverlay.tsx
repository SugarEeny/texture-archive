import { useState, useEffect, useMemo } from 'react';
import type { NavigateFunction } from 'react-router-dom';
import { CompletionActions } from './CompletionActions';
import { CompletionEmptyState } from './CompletionEmptyState';
import { CompletionListRow } from './CompletionListRow';
import { CompletionNextWork } from './CompletionNextWork';
import { CompletionRelatedRow } from './CompletionRelatedRow';
import { CompletionSummary } from './CompletionSummary';
import { useMasterData } from '../../contexts/useMasterData';
import { api } from '../../services/api';
import type { CompletionListResolved, CompletionListItem, ContentDetail } from '../../types/ui';
import { completionTarget, toCompletionSummary } from '../../utils/completionDisplay';
import { relationsForTab } from '../../utils/contentRelationDisplay';
import { relatedWorkTarget } from '../../utils/relatedWorks';
import type { RelationWork } from '../../types/contentRelation';

interface Props {
  open: boolean;
  content: Pick<
    ContentDetail,
    | 'id'
    | 'title'
    | 'thumbnailUrl'
    | 'contentTypeId'
    | 'totalPages'
    | 'parentContent'
    | 'relations'
    | 'nextWork'
  >;
  onClose: () => void;
  onReturnToList: () => void;
  onNavigate: NavigateFunction;
  /** テスト用に外から注入できる。省略時は open 時に API フェッチ */
  lists?: CompletionListResolved[];
}

export function ViewerCompletionOverlay({
  open,
  content,
  onClose,
  onReturnToList,
  onNavigate,
  lists: injectedLists
}: Props) {
  const [fetched, setFetched] = useState<{
    contentId: number;
    lists: CompletionListResolved[];
  } | null>(null);
  const { contentTypes } = useMasterData();
  const contentTypeNames = useMemo(
    () => new Map(contentTypes.map((t) => [t.id, t.name])),
    [contentTypes]
  );
  const contentId = content.id;

  useEffect(() => {
    if (!open || injectedLists !== undefined) return;
    let ignore = false;
    api
      .getCompletionLists(contentId)
      .then((res) => {
        if (!ignore) setFetched({ contentId, lists: res.lists });
      })
      .catch(() => {
        if (!ignore) setFetched({ contentId, lists: [] });
      });
    return () => {
      ignore = true;
    };
  }, [open, contentId, injectedLists]);

  // 別の作品のリスト・未取得は「取得中」。空状態を出すのは取得済みで 0 件のときだけ
  const current = fetched?.contentId === contentId ? fetched.lists : null;
  const lists = injectedLists ?? current;
  const { nextWork } = content;
  const related = relationsForTab(content.relations, nextWork);
  // 続きと関連は作品詳細に入っているので、読了リストの取得も設定も待たずに出す
  const isEmpty = lists !== null && lists.length === 0 && !nextWork && related.length === 0;

  if (!open) return null;

  const handleCardClick = (item: CompletionListItem) => {
    const { to, replace } = completionTarget(item);
    onNavigate(to, { replace });
  };

  const openRelatedWork = (work: RelationWork) => {
    const { to, replace } = relatedWorkTarget(work);
    onNavigate(to, { replace });
  };

  return (
    <div
      // 文字色もここで決める。文章ビューアーは本文の色（紙なら黒）を親に敷くので、継ぐと暗い面に埋もれる
      className='dark @container fixed inset-0 z-[80] bg-black/95 text-foreground backdrop-blur-md flex flex-col overflow-y-auto pt-[calc(2rem+env(safe-area-inset-top))] pr-[calc(2rem+env(safe-area-inset-right))] pb-[calc(2rem+env(safe-area-inset-bottom))] pl-[calc(2rem+env(safe-area-inset-left))]'
      onWheel={(e) => {
        if (e.deltaY < 0) onClose();
      }}
    >
      <div className='flex flex-col gap-8 w-full max-w-6xl mx-auto'>
        {/* 空状態は自分の主ボタンを持つので、要約側の操作列は出さない（同じボタンが 2 組並ぶ） */}
        <CompletionSummary {...toCompletionSummary(content)}>
          {!isEmpty && <CompletionActions onClose={onClose} onDismiss={onReturnToList} />}
        </CompletionSummary>
        {nextWork && <CompletionNextWork nextWork={nextWork} onOpenWork={openRelatedWork} />}
        <CompletionRelatedRow relations={related} onOpenWork={openRelatedWork} />
        {isEmpty ? (
          <CompletionEmptyState onClose={onClose} onDismiss={onReturnToList} />
        ) : (
          lists?.map((list) => (
            <CompletionListRow
              key={list.id}
              list={list}
              contentTypeNames={contentTypeNames}
              onCardClick={handleCardClick}
            />
          ))
        )}
      </div>
    </div>
  );
}
