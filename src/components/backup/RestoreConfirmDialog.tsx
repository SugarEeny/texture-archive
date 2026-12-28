import { Button } from '@/components/ui/button';
import { UnifiedModal } from '@/components/UnifiedModal';
import { formatSize } from '@/utils/fileUtils';
import { sourceLabel, type RestoreStep } from '@/hooks/useBackupRestore';
import type { BackupValidation } from '@/services/api/backupsApi';
import { BrandSpinner } from '@/components/common/BrandSpinner';

interface Props {
  step: RestoreStep;
  onConfirm: () => void;
  onCancel: () => void;
  /** 復元後は画面の状態が全部古いので、結果を読ませてから作り直す（自動では飛ばない） */
  onReload: () => void;
}

/** 復元した後に起きること。undo が無いので必ず全部見せる（`docs/design_system.md` 1.4: 警告は枠） */
const WARNINGS = [
  '現在のデータベースは失われます。直前の控えを自動で取ります',
  '作品のファイルは戻りません。復元後にストレージ管理で孤児を確認してください',
  '他の人のログインは全て切れます'
];

function ValidationBody({ validation }: { validation: BackupValidation }) {
  if (!validation.ok) {
    return (
      <>
        <p className='mt-2 text-sm text-destructive'>{validation.reason}</p>
        {validation.details && (
          <ul className='mt-2 space-y-1 text-xs text-muted-foreground'>
            {validation.details.map((d) => (
              <li key={d}>・{d}</li>
            ))}
          </ul>
        )}
      </>
    );
  }
  const { summary } = validation;
  return (
    <>
      <ul className='mt-3 space-y-1 text-xs text-muted-foreground'>
        <li>・作品 {summary.contents.toLocaleString('ja-JP')} 件</li>
        <li>
          ・ユーザー {summary.users} 人（うち管理者 {summary.adminUsers}）
        </li>
        <li>・サイズ {formatSize(summary.sizeBytes)}</li>
      </ul>
      <ul className='mt-3 space-y-1 rounded-lg border border-warning px-3 py-2 text-xs text-warning'>
        {WARNINGS.map((w) => (
          <li key={w}>{w}</li>
        ))}
      </ul>
    </>
  );
}

export function RestoreConfirmDialog({ step, onConfirm, onCancel, onReload }: Props) {
  const open = step.status !== 'idle';
  const busy = step.status === 'inspecting' || step.status === 'restoring';
  const canRestore = step.status === 'confirm' && step.validation.ok;

  return (
    <UnifiedModal
      open={open}
      onOpenChange={(v) => !v && onCancel()}
      // undo の無い操作。背景クリックで閉じて選び直しにしない
      closeOnBackdropClick={false}
      className='w-full space-y-4 p-6 sm:max-w-md'
    >
      {step.status !== 'idle' && (
        <div role='alertdialog' aria-modal='true'>
          <h2 className='text-lg font-semibold'>
            {step.status === 'done' ? '復元しました' : 'このバックアップで復元しますか？'}
          </h2>
          <p className='mt-1 truncate text-sm text-muted-foreground'>{sourceLabel(step.source)}</p>

          {step.status === 'inspecting' && (
            <p className='mt-3 flex items-center gap-2 text-sm text-muted-foreground'>
              <BrandSpinner size={14} />
              控えを検査しています
            </p>
          )}
          {step.status === 'confirm' && <ValidationBody validation={step.validation} />}
          {step.status === 'restoring' && (
            <p className='mt-3 flex items-center gap-2 text-sm text-muted-foreground'>
              <BrandSpinner size={14} />
              差し替えています。このまま待ってください
            </p>
          )}
          {step.status === 'done' && (
            <ul className='mt-3 space-y-1 text-xs text-muted-foreground'>
              <li>・直前の控え: {step.result.safetyBackup}</li>
              <li>
                {step.result.sessionKept
                  ? '・再読み込みすると復元した内容で表示されます'
                  : '・ログインし直してください（再読み込みするとログイン画面になります）'}
              </li>
            </ul>
          )}
          {step.status === 'error' && (
            <p className='mt-3 text-sm text-destructive'>{step.message}</p>
          )}

          <div className='mt-4 flex justify-end gap-2'>
            {step.status === 'done' ? (
              <Button onClick={onReload}>再読み込み</Button>
            ) : (
              <>
                <Button variant='outline' disabled={busy} onClick={onCancel}>
                  {canRestore ? 'キャンセル' : '閉じる'}
                </Button>
                {canRestore && (
                  <Button variant='destructive' onClick={onConfirm}>
                    復元する
                  </Button>
                )}
              </>
            )}
          </div>
        </div>
      )}
    </UnifiedModal>
  );
}
