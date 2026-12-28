import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { ErrorBanner } from '@/components/common/ErrorBanner';
import { CheckCard } from '@/components/common/CheckCard';
import { ApplyTargetSection } from '@/components/inbox/apply/ApplyTargetSection';
import { ApplyFieldsPanel } from '@/components/inbox/apply/ApplyFieldsPanel';
import { ApplyModeSection } from '@/components/inbox/apply/ApplyModeSection';
import { ApplyRunningPanel } from '@/components/inbox/apply/ApplyRunningPanel';
import { ApplyDonePanel } from '@/components/inbox/apply/ApplyDonePanel';
import { PlanPreview } from '@/components/inbox/apply/PlanPreview';
import { useMasterData } from '@/contexts/useMasterData';
import { useBackgroundTasks } from '@/contexts/BackgroundTaskContext';
import { useApplyPlan, DEFAULT_APPLY_OPTIONS } from '@/hooks/inbox/useApplyPlan';
import { useApplyTask } from '@/hooks/inbox/useApplyTask';
import { inboxApplyApi } from '@/services/api/inboxApplyApi';
import type { ApplyFieldSwitches, ApplyFilter } from '@/services/api/inboxApplyApi';
import { applySettingsLabel } from '@/utils/inbox/applySettingsLabel';
import { logger } from '@/utils/logger';
import { FLUSH_PX_MASTER } from '@/utils/safeArea';

const MOD = 'pages/inboxApply';

type Target = 'all' | 'unimportedPurchase';

/**
 * 採録を既にある作品へまとめて反映する。**初回移行のための道具**で、定常運用は
 * 「採録を先に送って、あとから1件ずつ作品を作る」（`/inbox` の導線）。
 *
 * 鍵が無い採録の突き合わせ（旧・要確認セクション）は撤去済み——
 * 採録一覧（`/inbox`）の右パネルから1件ずつ確定する運用に一本化した。
 * ここは鍵が一致する採録を**まとめて反映する1本の経路**だけを持つ。
 */
export default function InboxApplyPage() {
  const [fields, setFields] = useState<ApplyFieldSwitches>(DEFAULT_APPLY_OPTIONS.fields);
  const [overwrite, setOverwrite] = useState(false);
  const [target, setTarget] = useState<Target>('all');
  const [platform, setPlatform] = useState('');
  const [backup, setBackup] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isStarting, setIsStarting] = useState(false);
  // useApplyTask が拾う前の一瞬を埋める合図。task が終了状態を返した後も、
  // 「もう一度設定する」を押すまでは結果パネルを出し続ける
  const [startedLocally, setStartedLocally] = useState(false);
  const [resultDismissed, setResultDismissed] = useState(false);

  const { platforms } = useMasterData();
  const { refresh: refreshTasks } = useBackgroundTasks();
  const applyTask = useApplyTask(startedLocally);

  // 指定した絞り込みだけ載せる（false や '' はキーごと落とす。採録一覧と同じ流儀）
  const filter: ApplyFilter = useMemo(
    () => ({
      ...(platform ? { platform } : {}),
      ...(target === 'unimportedPurchase' ? { unimportedPurchaseOnly: true } : {})
    }),
    [platform, target]
  );
  const options = useMemo(() => ({ fields, overwrite }), [fields, overwrite]);
  const plan = useApplyPlan(filter, options);

  // 上書きは元に戻せない。バックアップを外す選択肢自体を消す（外すと戻す手段が無い）
  const backupRequired = overwrite;
  const effectiveBackup = backupRequired || backup;
  const settingsLabel = applySettingsLabel({
    platform,
    fields,
    overwrite,
    backup: effectiveBackup
  });

  const handleApply = async () => {
    setIsStarting(true);
    try {
      await inboxApplyApi.startApply({ filter, options, backup: effectiveBackup });
      // BackgroundTaskProvider は「走行中のものがある間だけ」ポーリングするので、
      // 開始直後に1度蹴って取り直させる（ポーリングを2本にしないための唯一の起点）
      refreshTasks();
      setResultDismissed(false);
      setStartedLocally(true);
      setError(null);
    } catch (err) {
      logger.error(MOD, '一括反映の開始に失敗', err);
      setError(err instanceof Error ? err.message : '一括反映を開始できませんでした');
    } finally {
      setIsStarting(false);
    }
  };

  const handleReset = () => {
    setResultDismissed(true);
    setStartedLocally(false);
    plan.reload();
  };

  let body: React.ReactNode;
  if (applyTask.status === 'running') {
    body = (
      <ApplyRunningPanel
        task={applyTask.task}
        settingsLabel={settingsLabel}
        onCancel={() => void applyTask.cancel()}
      />
    );
  } else if (applyTask.task && !resultDismissed) {
    body = <ApplyDonePanel task={applyTask.task} backup={effectiveBackup} onReset={handleReset} />;
  } else {
    body = (
      <div className='grid min-h-0 flex-1 grid-cols-1 gap-8 overflow-y-auto lg:grid-cols-[400px_minmax(0,1fr)] lg:items-start lg:overflow-visible'>
        <div className='flex flex-col gap-6 lg:border-r lg:border-border lg:pr-8'>
          <ApplyTargetSection
            platform={platform}
            platforms={platforms}
            onPlatformChange={setPlatform}
            target={target}
            onTargetChange={setTarget}
          />
          <ApplyFieldsPanel fields={fields} onFieldsChange={setFields} />
          <ApplyModeSection overwrite={overwrite} onOverwriteChange={setOverwrite} />
          <div className='flex flex-col gap-3 border-t border-border pt-4'>
            <CheckCard
              id='apply-backup'
              label='実行前にデータベースをバックアップする'
              note={overwrite ? '上書き時は必須（外せません）' : undefined}
              checked={effectiveBackup}
              onCheckedChange={setBackup}
              disabled={overwrite}
            />
            <Button
              type='button'
              className='w-full'
              disabled={isStarting || plan.total === 0}
              onClick={() => void handleApply()}
            >
              {plan.total.toLocaleString('ja-JP')} 件に適用する
            </Button>
          </div>
        </div>

        <div className='min-w-0 lg:h-full lg:overflow-y-auto'>
          <PlanPreview
            total={plan.total}
            rows={plan.rows}
            isLoading={plan.isLoading}
            hasMore={plan.hasMore}
            onLoadMore={() => void plan.loadMore()}
          />
        </div>
      </div>
    );
  }

  return (
    <div className={`flex h-full flex-col gap-4 pt-5 ${FLUSH_PX_MASTER}`}>
      <ErrorBanner error={error} onDismiss={() => setError(null)} />
      <div className='flex items-center gap-2'>
        <h1 className='text-xl font-bold tracking-[-0.01em]'>一括反映</h1>
        <Button asChild type='button' variant='outline' size='sm' className='ml-auto'>
          <Link to='/inbox'>採録一覧へ</Link>
        </Button>
      </div>
      <p className='text-xs text-muted-foreground'>
        商品 ID
        が一致する採録を、既にある作品へまとめて反映します。定常運用は採録一覧から1件ずつです
      </p>
      {body}
    </div>
  );
}
