import { useState } from 'react';
import { Trash2 } from 'lucide-react';
import { Link } from 'react-router-dom';
import { CenteredSpinner } from '@/components/common/CenteredSpinner';
import { ErrorBanner } from '@/components/common/ErrorBanner';
import { ImportStep } from '@/components/folder-import/import/ImportStep';
import { ImportStepNav } from '@/components/folder-import/ImportStepNav';
import { ImportTaskStrip } from '@/components/folder-import/ImportTaskStrip';
import { MatchStep } from '@/components/folder-import/match/MatchStep';
import {
  RegisterNewDialog,
  type RegisterNewSource
} from '@/components/folder-import/register/RegisterNewDialog';
import { ScanSetupStep } from '@/components/folder-import/setup/ScanSetupStep';
import { UnregisteredTagsNote } from '@/components/folder-import/UnregisteredTagsNote';
import { Button } from '@/components/ui/button';
import {
  useFolderImportTask,
  type FolderImportTaskKind
} from '@/hooks/folderImport/useFolderImportTask';
import { selectionOfItems, useImportPicks } from '@/hooks/folderImport/useImportPicks';
import { useImportStepParam, type ImportStepKey } from '@/hooks/folderImport/useImportStepParam';
import { useLoaded } from '@/hooks/folderImport/useLoaded';
import { api } from '@/services/api';
import type { TaskSnapshot } from '@/types/backgroundTasks';
import type { FolderImportItemDto } from '@/types/folderImport';
import { importPathLabel } from '@/utils/folderImport/importScanSettings';
import { FLUSH_PX_MASTER } from '@/utils/safeArea';

const messageOf = (err: unknown) => (err instanceof Error ? err.message : '処理に失敗しました');

/**
 * NAS のフォルダからの取り込み（`/inbox/folders`。admin 限定。認可の実体はサーバー側）。
 * 走査の設定 → 照合の確認 → 取り込み の 3 段階。途中の内容はすべてサーバーに残るので、
 * 画面を閉じても続きから行える。
 */
export default function InboxFoldersPage() {
  const { step: stepParam, scanId, goTo } = useImportStepParam();
  const status = useLoaded('status', () => api.getFolderImportStatus());
  const picks = useImportPicks();
  const [revision, setRevision] = useState(0);
  const [showResult, setShowResult] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [registering, setRegistering] = useState<RegisterNewSource | null>(null);

  const refresh = () => {
    setRevision((r) => r + 1);
    status.reload();
  };
  const handleFinished = (kind: FolderImportTaskKind, finished: TaskSnapshot | null) => {
    refresh();
    // 走査・照合をやり直すと行が作り直されるので、選びかけは持ち越さない
    picks.clear();
    setRegistering(null);
    if (kind === 'import') {
      setShowResult(true);
      // 段階の指定が無いまま開いていたら、結果を見せずに照合へ移ってしまう
      if (stepParam === null) goTo('import');
    } else if (finished?.status === 'failed') {
      // 元ファイルの片付けは、消さなかった理由も failures に入る。止まった理由は summary
      const failure = kind === 'sourceDelete' ? null : finished.failures[0]?.reason;
      setError(failure ?? finished.summary ?? '途中で失敗しました');
    } else if (kind === 'scan' && finished?.status === 'succeeded') goTo('match');
  };
  const { task, running, start, cancel } = useFolderImportTask(handleFinished);
  const busy = running !== null;

  const scans = status.data?.scans ?? [];
  const defaultStep: ImportStepKey =
    running === 'import' ? 'import' : scans.some((scan) => scan.itemCount > 0) ? 'match' : 'scan';
  const step = stepParam ?? defaultStep;

  const handleStart = (request: () => Promise<TaskSnapshot>) => {
    setError(null);
    start(request).catch((err: unknown) => {
      setError(messageOf(err));
      refresh();
    });
  };
  const handleCancel = () => {
    cancel().catch((err: unknown) => setError(messageOf(err)));
  };
  const handleStep = (next: ImportStepKey) => {
    status.reload();
    setRevision((r) => r + 1);
    goTo(next);
  };
  /** 選び直した後なので、前回の結果ではなく確認を出す */
  const handleProceed = () => {
    setShowResult(false);
    handleStep('import');
  };
  const handleDiscard = () => {
    api
      .discardFolderImportRun()
      .then(() => handleStep('match'))
      .catch((err: unknown) => setError(messageOf(err)));
  };
  const handleRegisterNew = (item: FolderImportItemDto | null) =>
    setRegistering(
      item === null
        ? picks
        : { count: 1, items: [item], all: null, toSelection: () => selectionOfItems([item]) }
    );
  const handleRegistered = () => {
    setRegistering(null);
    picks.clear();
    refresh();
  };

  const scan = scans.find(({ id }) => id === scanId);
  /** サークルを持ち主にできるのは、選んだ件がすべて購入の走査のものであるとき */
  const canUsePublisher = ({ items, all }: RegisterNewSource) => {
    const routeOf = (id: number) => scans.find((row) => row.id === id)?.route;
    const routes =
      all === null
        ? items.map((item) => routeOf(item.scanId))
        : all.scanId === null
          ? scans.map(({ route }) => route)
          : [routeOf(all.scanId)];
    return routes.every((route) => route === 'purchase');
  };

  return (
    <div className={`relative flex h-full flex-col gap-3 pt-5 lg:gap-4 ${FLUSH_PX_MASTER}`}>
      <div className='flex flex-wrap items-center gap-x-4 gap-y-2'>
        <h1 className='text-xl font-bold tracking-[-0.01em] max-lg:sr-only'>フォルダインポート</h1>
        <ImportStepNav current={step} onSelect={handleStep} />
        <Button asChild variant='outline' className='sm:ml-auto'>
          <Link to='/inbox/folders/cleanup'>
            <Trash2 size={16} />
            元ファイルの片付け
          </Link>
        </Button>
      </div>
      {busy && task !== null && !(running === 'import' && step === 'import') && (
        <ImportTaskStrip task={task} onCancel={handleCancel} />
      )}
      {status.data === null ? (
        status.isLoading ? (
          <CenteredSpinner />
        ) : (
          <p className='py-16 text-center text-sm text-destructive'>{status.error}</p>
        )
      ) : step === 'match' ? (
        <MatchStep
          scan={scan ? { id: scan.id, label: importPathLabel(scan.rootPath) } : null}
          onClearScan={() => goTo('match')}
          picks={picks}
          revision={revision}
          busy={busy}
          onRematch={() => handleStart(() => api.startFolderImportRematch())}
          onProceed={handleProceed}
          onRegisterNew={handleRegisterNew}
        />
      ) : (
        <div className='min-h-0 flex-1 overflow-y-auto pb-8'>
          {!busy && <UnregisteredTagsNote />}
          {step === 'scan' ? (
            <ScanSetupStep
              status={status.data}
              busy={busy}
              onScan={(settings) => handleStart(() => api.startFolderImportScan(settings))}
              onOpenScan={(id) => goTo('match', id)}
            />
          ) : (
            <div className='w-full max-w-190'>
              <ImportStep
                state={{ task, running }}
                revision={revision}
                showResult={showResult}
                onShowResult={() => setShowResult(true)}
                onStart={handleStart}
                onDiscard={handleDiscard}
                onCancel={handleCancel}
                onBack={() => handleStep('match')}
                onScanAnother={() => handleStep('scan')}
              />
            </div>
          )}
        </div>
      )}
      {registering !== null && (
        <RegisterNewDialog
          source={registering}
          canUsePublisher={canUsePublisher(registering)}
          onClose={() => setRegistering(null)}
          onRegistered={handleRegistered}
        />
      )}
      <ErrorBanner error={error} onDismiss={() => setError(null)} />
    </div>
  );
}
