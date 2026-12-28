import { BULK_TASKS } from '@/components/bulk-tasks/bulkTaskRegistry';
import { FLUSH_PX_5 } from '@/utils/safeArea';

/**
 * 管理 > 一括処理。時間のかかる保守作業（ComicInfo の一括書き込みなど）を並べる。
 *
 * カードの中身は `bulkTaskRegistry.tsx` の登録表に任せる。処理を増やすときは
 * この画面ではなくあちらへ 1 行足す（設定画面のカテゴリ登録と同じ拡張点）。
 */
export default function BulkTasksPage() {
  return (
    <div className={`h-full overflow-y-auto py-4 sm:py-5 ${FLUSH_PX_5}`}>
      <div className='mx-auto max-w-3xl space-y-6 pb-6'>
        <div className='space-y-1'>
          <h1 className='text-lg font-semibold max-lg:sr-only'>一括処理</h1>
          <p className='text-sm text-muted-foreground'>
            時間のかかる処理をまとめて実行します。進捗はヘッダーのバックグラウンドタスクに出ます。
          </p>
        </div>

        {BULK_TASKS.map(({ id, Panel, ...meta }) => (
          <Panel key={id} {...meta} />
        ))}
      </div>
    </div>
  );
}
