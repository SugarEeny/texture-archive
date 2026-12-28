import { useMemo, useState } from 'react';
import { History } from 'lucide-react';
import { Button } from '../ui/button';
import { ContentAddTiles } from '../common/ContentAddEntries';
import { TaskSectionHeading } from './TaskSectionHeading';
import { HistoryResultChips } from './HistoryResultChips';
import { HistoryRow } from './HistoryRow';
import { kindOfType } from '../bookmarkList/bookmarkListEntry';
import { useUploadTaskHistory } from '../../hooks/uploadTasks/useUploadTaskHistory';
import { useLoadMoreSentinel } from '../../hooks/useLoadMoreSentinel';
import { groupHistoryByDay } from '../../utils/uploadTasks/groupHistoryByDay';
import type { UploadTaskResult } from '../../../server/helpers/uploadTasks/uploadTaskTypes';

interface Props {
  /** admin か。ユーザー名 tag と、空のときの「作品を追加」を出す */
  showUser: boolean;
  /** admin の絞り込み（undefined = すべて） */
  userId: string | undefined;
  /** 値が変わったら 1 ページ目を取り直す（結果フィルタは保つ。進行中のタスクが終わったときなど） */
  refreshKey?: string | number;
}

function EmptyHistory({ canAdd }: { canAdd: boolean }) {
  return (
    <div className='flex flex-col items-center gap-2 rounded-xl border border-border bg-card px-4 py-10 text-center'>
      <History className='size-7 text-muted-foreground' strokeWidth={1.5} aria-hidden />
      <p className='text-sm font-medium'>アップロードの履歴はまだありません</p>
      <p className='text-xs text-muted-foreground'>
        作品を追加または編集してファイルを送ると、ここに結果が残ります。
      </p>
      {canAdd && (
        <div className='mt-2 flex w-full flex-col items-center gap-2'>
          <p className='text-xs font-medium'>作品を追加</p>
          <ContentAddTiles />
        </div>
      )}
    </div>
  );
}

/**
 * 「履歴」。結果チップで絞り込み、日付ごとに区切って並べ、下までスクロールすると続きを読み込む。
 * 外枠が `@container`（行は幅で PC / SP を切り替える）。
 */
export function HistorySection({ showUser, userId, refreshKey }: Props) {
  const [result, setResult] = useState<UploadTaskResult>('all');
  const history = useUploadTaskHistory(result, userId);
  const { tasks, counts, total, isLoading, isLoadingMore, hasMore, error, loadMore, reload } =
    history;

  // refreshKey が変わった描画で 1 回だけ取り直す（effect で setState しないための
  // 「前の値を state に持って描画中に比べる」形。再マウントしないのでチップの選択は残る）
  const [seenRefreshKey, setSeenRefreshKey] = useState(refreshKey);
  if (seenRefreshKey !== refreshKey) {
    setSeenRefreshKey(refreshKey);
    reload();
  }

  // 「今日・昨日」の基準は描画の時点でよい（日付をまたいで開きっぱなしでも次の取得で追いつく）
  const groups = useMemo(() => groupHistoryByDay(tasks, new Date()), [tasks]);
  const sentinelRef = useLoadMoreSentinel(loadMore, hasMore && !isLoadingMore, tasks.length);

  let body;
  if (isLoading) {
    body = <p className='py-6 text-center text-sm text-muted-foreground'>読み込み中…</p>;
  } else if (error) {
    body = (
      <div className='flex flex-col items-center gap-2 rounded-xl border border-border bg-card px-4 py-6'>
        <p className='text-sm text-destructive'>{error}</p>
        <Button variant='outline' size='sm' onClick={reload}>
          再読み込み
        </Button>
      </div>
    );
  } else if (tasks.length === 0) {
    body =
      result === 'all' ? (
        <EmptyHistory canAdd={showUser} />
      ) : (
        <p className='rounded-xl border border-border bg-card px-4 py-6 text-center text-sm text-muted-foreground'>
          該当する履歴はありません
        </p>
      );
  } else {
    body = (
      <div className='overflow-hidden rounded-xl border border-border bg-card'>
        {groups.map((g) => (
          <div key={g.dateKey}>
            <h3 className='px-4 pt-3 pb-1 text-[11px] font-bold uppercase tracking-[0.08em] text-muted-foreground'>
              {g.relative ? `${g.relative} ${g.dateKey}` : g.dateKey}
            </h3>
            <ul>
              {g.tasks.map((task) => (
                <HistoryRow
                  key={task.id}
                  task={task}
                  showUser={showUser}
                  bookmarkResult={task.bookmarkResult}
                  bookmarkKind={task.contentTypeId ? kindOfType(task.contentTypeId) : null}
                />
              ))}
            </ul>
          </div>
        ))}
        {hasMore && (
          <p
            ref={sentinelRef}
            className='px-4 py-3 text-center text-xs text-muted-foreground'
            data-testid='history-footer'
          >
            下へスクロールすると続きを読み込みます（{tasks.length.toLocaleString('ja-JP')} /{' '}
            {total.toLocaleString('ja-JP')} 件）
          </p>
        )}
      </div>
    );
  }

  return (
    <section className='@container' aria-label='履歴'>
      <TaskSectionHeading
        title='履歴'
        count={counts.all}
        right={<HistoryResultChips value={result} counts={counts} onChange={setResult} />}
      />
      {body}
    </section>
  );
}
