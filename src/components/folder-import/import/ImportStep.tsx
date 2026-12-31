import { CenteredSpinner } from '@/components/common/CenteredSpinner';
import type { FolderImportTaskState } from '@/hooks/folderImport/useFolderImportTask';
import { useLoaded } from '@/hooks/folderImport/useLoaded';
import { api } from '@/services/api';
import type { TaskSnapshot } from '@/types/backgroundTasks';
import { ImportConfirmPanel } from './ImportConfirmPanel';
import { ImportResultPanel } from './ImportResultPanel';
import { ImportRunningPanel } from './ImportRunningPanel';

interface Props {
  state: Pick<FolderImportTaskState, 'task' | 'running'>;
  revision: number;
  /** 取り込みが終わった直後。対象が残っていても、先に結果を見せる */
  showResult: boolean;
  onShowResult: () => void;
  onStart: (request: () => Promise<TaskSnapshot>) => void;
  onDiscard: () => void;
  onCancel: () => void;
  onBack: () => void;
  onScanAnother: () => void;
}

const loadStep = async () => {
  const [preview, run, failures] = await Promise.all([
    api.getFolderImportPreview(),
    api.getLatestFolderImportRun(),
    api.getFolderImportFailures()
  ]);
  return { preview, run, failures };
};

/** 3. 取り込み。始める前の確認・実行中・結果のどれかを出す */
export function ImportStep({
  state,
  revision,
  showResult,
  onShowResult,
  onStart,
  onDiscard,
  onCancel,
  onBack,
  onScanAnother
}: Props) {
  const { task, running } = state;
  const isImporting = running === 'import';
  const { data, isLoading, error } = useLoaded(isImporting ? null : `import:${revision}`, loadStep);

  if (isImporting && task !== null) return <ImportRunningPanel task={task} onCancel={onCancel} />;
  if (isLoading) return <CenteredSpinner />;
  if (data === null) {
    return <p className='py-16 text-center text-sm text-destructive'>{error}</p>;
  }
  const { preview, run, failures } = data;
  const busy = running !== null;
  // 途中の取り込みが残っている間は、新しく始められない
  if (run !== null && (run.remaining > 0 || showResult || preview.total === 0)) {
    return (
      <ImportResultPanel
        run={run}
        failures={failures}
        busy={busy}
        onResume={() => onStart(() => api.resumeFolderImportRun())}
        onDiscard={onDiscard}
        onRetry={() => onStart(() => api.retryFailedFolderImport())}
        onScanAnother={onScanAnother}
      />
    );
  }
  return (
    <ImportConfirmPanel
      preview={preview}
      busy={busy}
      onShowLastRun={run === null ? null : onShowResult}
      onBack={onBack}
      onStart={() => onStart(() => api.startFolderImportRun(preview.total))}
    />
  );
}
