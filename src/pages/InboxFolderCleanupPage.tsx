import { useState } from 'react';
import { ChevronLeft } from 'lucide-react';
import { Link } from 'react-router-dom';
import { CenteredSpinner } from '@/components/common/CenteredSpinner';
import { ErrorBanner } from '@/components/common/ErrorBanner';
import { CleanupResultPanel } from '@/components/folder-import/cleanup/CleanupResultPanel';
import { CleanupRunningPanel } from '@/components/folder-import/cleanup/CleanupRunningPanel';
import { CleanupSelectPanel } from '@/components/folder-import/cleanup/CleanupSelectPanel';
import { KeptSourceList } from '@/components/folder-import/cleanup/KeptSourceList';
import { ImportTaskStrip } from '@/components/folder-import/ImportTaskStrip';
import { useFolderImportTask } from '@/hooks/folderImport/useFolderImportTask';
import { useLoaded } from '@/hooks/folderImport/useLoaded';
import { api } from '@/services/api';
import { FOLDER_IMPORT_TASK_LABELS, type SourceCompareMode } from '@/types/folderImport';
import { cleanupTotals } from '@/utils/folderImport/sourceCleanupView';
import { FLUSH_PX_MASTER } from '@/utils/safeArea';

interface CleanupRequest {
  scanIds: ReadonlySet<number>;
  compare: SourceCompareMode;
}

const messageOf = (err: unknown) => (err instanceof Error ? err.message : '処理に失敗しました');
const ignoreFinished = () => {};

const loadCleanup = async () => {
  const [cleanup, kept] = await Promise.all([api.getSourceCleanup(), api.getKeptSources()]);
  return { cleanup, kept };
};

/**
 * 取り込み済みの元ファイルの片付け（`/inbox/folders/cleanup`。admin 限定。認可の実体はサーバー側）。
 * 消してよいかはサーバーが 1 件ずつ保存先と比べて決める。ここではフォルダと比べ方を選ぶだけ。
 */
export default function InboxFolderCleanupPage() {
  const { task, running, start, cancel } = useFolderImportTask(ignoreFinished);
  const [selected, setSelected] = useState<ReadonlySet<number>>(new Set());
  // 中身を読まない比べ方は、始めるたびに選んでもらう（前の選択を覚えない）
  const [compare, setCompare] = useState<SourceCompareMode>('full');
  /** この画面で始めたもの。途中で止まったときに、同じフォルダと比べ方で続ける */
  const [started, setStarted] = useState<CleanupRequest>({ scanIds: new Set(), compare: 'full' });
  const [dismissed, setDismissed] = useState<string | null>(null);
  const [isStarting, setIsStarting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isDeleting = running === 'sourceDelete';
  // 処理が変わるたびに取り直す。消している間の数は、進み具合の方に出る
  const {
    data,
    isLoading,
    error: loadError,
    reload
  } = useLoaded(
    isDeleting ? null : `source-cleanup:${task?.startedAt ?? ''}:${task?.status ?? ''}`,
    loadCleanup
  );
  const busy = running !== null || isStarting;
  const result =
    task !== null &&
    task.status !== 'running' &&
    task.label === FOLDER_IMPORT_TASK_LABELS.sourceDelete &&
    task.startedAt !== dismissed
      ? task
      : null;

  const handleToggle = (scanId: number) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (!next.delete(scanId)) next.add(scanId);
      return next;
    });
  const handleStart = (request: CleanupRequest) => {
    if (data === null) return;
    const { count } = cleanupTotals(data.cleanup.scans, request.scanIds);
    setError(null);
    setIsStarting(true);
    setStarted(request);
    start(() => api.startSourceCleanup([...request.scanIds], count, request.compare))
      .then(() => {
        setSelected(new Set());
        setCompare('full');
      })
      .catch((err: unknown) => {
        setError(messageOf(err));
        reload();
      })
      .finally(() => setIsStarting(false));
  };
  const handleCancel = () => {
    cancel().catch((err: unknown) => setError(messageOf(err)));
  };

  let body: React.ReactNode;
  if (isDeleting && task !== null) {
    body = <CleanupRunningPanel task={task} onCancel={handleCancel} />;
  } else if (isLoading) {
    body = <CenteredSpinner />;
  } else if (data === null) {
    body = <p className='py-16 text-center text-sm text-destructive'>{loadError}</p>;
  } else if (result !== null) {
    const isStopped = result.status !== 'succeeded';
    body = (
      <CleanupResultPanel
        task={result}
        kept={data.kept}
        remaining={isStopped ? cleanupTotals(data.cleanup.scans, started.scanIds).unchecked : 0}
        busy={busy}
        onResume={() => handleStart(started)}
        onBack={() => setDismissed(result.startedAt)}
      />
    );
  } else {
    body = (
      <div className='flex flex-col gap-8'>
        <CleanupSelectPanel
          cleanup={data.cleanup}
          selected={selected}
          compare={compare}
          busy={busy}
          onToggle={handleToggle}
          onCompareChange={setCompare}
          onStart={() => handleStart({ scanIds: selected, compare })}
        />
        <KeptSourceList rows={data.kept} />
      </div>
    );
  }

  return (
    <div className={`relative flex h-full flex-col gap-3 pt-5 lg:gap-4 ${FLUSH_PX_MASTER}`}>
      <div className='flex flex-col items-start gap-1'>
        <Link
          to='/inbox/folders'
          className='flex items-center gap-1 text-xs font-medium text-primary hover:underline'
        >
          <ChevronLeft size={14} aria-hidden />
          フォルダインポート
        </Link>
        <h1 className='text-xl font-bold tracking-[-0.01em]'>元ファイルの片付け</h1>
      </div>
      {running !== null && !isDeleting && task !== null && (
        <ImportTaskStrip task={task} onCancel={handleCancel} />
      )}
      <div className='min-h-0 flex-1 overflow-y-auto pb-8'>
        <div className='w-full max-w-220'>{body}</div>
      </div>
      <ErrorBanner error={error} onDismiss={() => setError(null)} />
    </div>
  );
}
