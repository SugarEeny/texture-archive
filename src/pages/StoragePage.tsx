import { useNavigate } from 'react-router-dom';
import { FLUSH_PX_5 } from '../utils/safeArea';
import { useAuth } from '../contexts/AuthContext';
import { useStorageOverview } from '../hooks/useStorageOverview';
import { DiskSummaryCard } from '../components/storage/DiskSummaryCard';
import { UsageBucketList } from '../components/storage/UsageBucketList';
import { ContentTypeBreakdown } from '../components/storage/ContentTypeBreakdown';
import { ContentSizeList } from '../components/storage/ContentSizeList';
import { TrashUsageCard } from '../components/storage/TrashUsageCard';
import { OrphanWarning } from '../components/storage/OrphanWarning';
import { CleanupSectionContainer } from '../components/storage/CleanupSection';

/**
 * ストレージの使用状況。表示は全員、削除は admin のみ（実体の認可はサーバー側）。
 * 走査はサーバーでキャッシュされるので、更新は「再スキャン」の明示操作で行う。
 */
export default function StoragePage() {
  const { overview, isLoading, error, reload, rescan } = useStorageOverview();
  const { isAdmin } = useAuth();
  const navigate = useNavigate();

  return (
    <div className={`h-full overflow-y-auto py-4 sm:py-5 ${FLUSH_PX_5}`}>
      <div className='mx-auto max-w-3xl'>
        <h1 className='mb-1 text-lg font-semibold max-lg:sr-only'>ストレージ</h1>
        <p className='mb-4 text-sm text-muted-foreground'>
          データの使用状況を確認し、不要なキャッシュを削除できます。
        </p>

        {error && (
          <div className='mb-3 rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive'>
            {error}
            <button type='button' onClick={() => void reload()} className='ml-2 underline'>
              再試行
            </button>
          </div>
        )}

        {!overview ? (
          <p className='text-sm text-muted-foreground'>
            {isLoading ? 'スキャンしています…' : '情報がありません'}
          </p>
        ) : (
          <div className='space-y-4 pb-6'>
            <DiskSummaryCard
              disk={overview.disk}
              dataTotal={overview.data.total}
              scannedAt={overview.scannedAt}
              busy={isLoading}
              onRescan={() => void rescan()}
            />
            <UsageBucketList buckets={overview.data.buckets} total={overview.data.total} />
            <ContentTypeBreakdown contentTypes={overview.contentTypes} />
            <TrashUsageCard trash={overview.trash} onOpenTrash={() => navigate('/trash')} />
            <ContentSizeList contents={overview.contents} />
            <OrphanWarning orphans={overview.orphans} />
            {isAdmin && <CleanupSectionContainer onChanged={reload} />}
          </div>
        )}
      </div>
    </div>
  );
}
