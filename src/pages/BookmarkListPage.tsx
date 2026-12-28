import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { BookmarkX } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { FLUSH_PX_MASTER } from '@/utils/safeArea';
import { useBookmarkListDetail } from '@/hooks/useBookmarkListDetail';
import { useBookmarkLists } from '@/hooks/useBookmarkLists';
import { useBookmarkListPlaybackControls } from '@/hooks/useBookmarkListPlaybackControls';
import { buildPlaybackSteps } from '@/utils/bookmarkListPlayback';
import { BookmarkListDetail } from '@/components/bookmarkList/BookmarkListDetail';
import { BookmarkListHeader } from '@/components/bookmarkList/BookmarkListHeader';
import { BookmarkListKindChips } from '@/components/bookmarkList/BookmarkListKindChips';
import { BookmarkListRow } from '@/components/bookmarkList/BookmarkListRow';
import { BookmarkListSortable } from '@/components/bookmarkList/BookmarkListSortable';
import { ViewerBookmarkSplitLayout } from '@/components/viewer/list/ViewerBookmarkSplitLayout';
import {
  countByKind,
  filterByKind,
  totalDurationMs,
  type BookmarkListEntry,
  type BookmarkListKindFilter
} from '@/components/bookmarkList/bookmarkListEntry';

function EmptyState({ onFind }: { onFind?: () => void }) {
  if (!onFind) {
    // 他人のリスト: 追加の仕方は案内しない（自分のものではない）
    return (
      <div className='flex flex-col items-center gap-2 border-t border-border py-16 text-center'>
        <BookmarkX className='size-7 text-muted-foreground' strokeWidth={1.5} />
        <p className='text-sm text-muted-foreground'>表示できる項目がありません</p>
      </div>
    );
  }
  // design_system §7.8（アイコン 28px + 何が無いか + どうすれば良いか + ボタン 1 つ）
  return (
    <div className='flex flex-col items-center gap-2 border-t border-border py-16 text-center'>
      <BookmarkX className='size-7 text-muted-foreground' strokeWidth={1.5} />
      <p className='text-sm text-muted-foreground'>まだブックマークが入っていません</p>
      <p className='text-[11px] text-muted-foreground'>
        ビューアーのブックマークから「リストに追加」で入れられます
      </p>
      <Button variant='secondary' size='sm' className='mt-2' onClick={onFind}>
        作品を探す
      </Button>
    </div>
  );
}

function Message({ children }: { children: string }) {
  return (
    <div className={`h-full pt-5 ${FLUSH_PX_MASTER}`}>
      <p className='py-16 text-center text-sm text-muted-foreground'>{children}</p>
    </div>
  );
}

/** :id が変わったときに状態（絞り込み・選択・取得結果）を引きずらないよう、本体は key で作り直す */
function BookmarkListPageBody({ listId }: { listId: number }) {
  const navigate = useNavigate();
  const { status, detail, entries, moveItem, removeItem } = useBookmarkListDetail(listId);
  const { bookmarkLists, isLoading: listsLoading } = useBookmarkLists();
  const [filter, setFilter] = useState<BookmarkListKindFilter>('all');

  const storeMeta = bookmarkLists.find((l) => l.id === listId);
  // 名前・アイコン・共有はストア（楽観更新）を優先し、所有者や隠した件数は詳細から
  const meta = detail ? { ...detail, ...storeMeta } : storeMeta;
  const isOwner = meta?.isOwner ?? true;
  // サイドバーから削除されたら（一度見えていた一覧から消えたら）このページを離れる
  const seenInStore = useRef(false);
  // 他人のリストが一覧から外れたのは共有が終わったとき。離れず、詳細の取り直し結果（共有終了の表示）に任せる
  const othersList = status === 'shareEnded' || (detail !== null && !detail.isOwner);
  useEffect(() => {
    if (storeMeta) seenInStore.current = true;
    else if (seenInStore.current && !listsLoading && !othersList)
      navigate('/contents', { replace: true });
  }, [storeMeta, listsLoading, othersList, navigate]);

  const counts = useMemo(() => countByKind(entries), [entries]);
  // 絞り込んだ種類が 0 件になったら（外した・消えた）「すべて」へ戻す
  const activeFilter = counts[filter] === 0 ? 'all' : filter;
  const shown = useMemo(() => filterByKind(entries, activeFilter), [entries, activeFilter]);
  const totalMs = useMemo(() => totalDurationMs(entries), [entries]);

  const handleGoto = useCallback(
    (entry: BookmarkListEntry) => {
      if (entry.gotoUrl) navigate(entry.gotoUrl);
    },
    [navigate]
  );
  const { start } = useBookmarkListPlaybackControls();
  const listName = meta?.name ?? detail?.name ?? '';
  const handlePlay = useCallback(
    (kind: BookmarkListKindFilter) =>
      start({ listId, listName, filter: kind, steps: buildPlaybackSteps(entries, kind) }),
    [start, listId, listName, entries]
  );
  const handleRemove = useCallback(
    (entry: BookmarkListEntry) => removeItem(entry.id),
    [removeItem]
  );

  if (status === 'loading') {
    return <div className='p-8 text-sm text-muted-foreground'>読み込み中...</div>;
  }
  if (status === 'shareEnded') return <Message>このブックマークリストは共有が終わりました</Message>;
  if (status === 'notFound' || !detail)
    return <Message>ブックマークリストが見つかりません</Message>;

  return (
    <div className={`@container flex h-full flex-col pt-5 ${FLUSH_PX_MASTER}`}>
      <BookmarkListHeader
        listId={listId}
        name={meta?.name ?? detail.name}
        icon={meta?.icon ?? detail.icon}
        isOwner={isOwner}
        ownerName={detail.ownerName}
        isShared={meta?.isShared}
        hiddenCount={detail.hiddenCount}
        counts={counts}
        totalMs={totalMs}
        filter={activeFilter}
        onPlay={handlePlay}
      />
      {entries.length === 0 ? (
        <EmptyState onFind={isOwner ? () => navigate('/contents') : undefined} />
      ) : (
        <div className='min-h-0 flex-1 border-t border-border'>
          <BookmarkListSortable entries={entries} onMove={moveItem}>
            <ViewerBookmarkSplitLayout
              entries={shown}
              currentId={null}
              orderLabel='手動'
              listBarLeading={
                <BookmarkListKindChips counts={counts} value={activeFilter} onChange={setFilter} />
              }
              listWidthClass='w-105'
              sheetTitle='ブックマークの詳細'
              renderRow={(entry, slot) => (
                <BookmarkListRow
                  key={entry.id}
                  entry={entry}
                  selected={slot.selected}
                  sortable={activeFilter === 'all'}
                  readOnly={!isOwner}
                  onSelect={slot.onSelect}
                />
              )}
              renderDetail={(entry, { layout, onClose, grabHandlers }) => (
                <BookmarkListDetail
                  entry={entry}
                  index={shown.indexOf(entry) + 1}
                  total={shown.length}
                  layout={layout}
                  onGoto={handleGoto}
                  onRemove={isOwner ? handleRemove : undefined}
                  commentOwner={isOwner ? undefined : detail.ownerName}
                  onClose={onClose}
                  grabHandlers={grabHandlers}
                />
              )}
            />
          </BookmarkListSortable>
        </div>
      )}
    </div>
  );
}

export default function BookmarkListPage() {
  const { id } = useParams();
  return <BookmarkListPageBody key={id} listId={Number(id)} />;
}
