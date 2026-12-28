import { useCallback, useState } from 'react';
import { api } from '../services/api';
import type { BackupValidation, RestoreResult } from '../services/api/backupsApi';

/** 復元元。サーバーにある控えか、手元で選んだファイルか */
export type RestoreSource = { kind: 'server'; name: string } | { kind: 'upload'; file: File };

/**
 * 復元の進み。`idle` 以外はダイアログが開いている。
 * 検査（inspecting → confirm）と実行（restoring → done）を分けるのは、何が入るか見せてから
 * 上書きさせるため。`confirm` で `validation.ok` が false なら実行に進めない。
 */
export type RestoreStep =
  | { status: 'idle' }
  | { status: 'inspecting'; source: RestoreSource }
  | { status: 'confirm'; source: RestoreSource; validation: BackupValidation }
  | { status: 'restoring'; source: RestoreSource }
  | { status: 'done'; source: RestoreSource; result: RestoreResult }
  | { status: 'error'; source: RestoreSource; message: string };

interface UseBackupRestoreReturn {
  step: RestoreStep;
  /** 検査を投げてダイアログを開く */
  begin: (source: RestoreSource) => Promise<void>;
  /** `confirm` 段でだけ効く。実行して `done` か `error` へ */
  confirm: () => Promise<void>;
  /** どの段からでも `idle` へ（実行中は無視） */
  cancel: () => void;
}

export function sourceLabel(source: RestoreSource): string {
  return source.kind === 'server' ? source.name : source.file.name;
}

function inspect(source: RestoreSource): Promise<BackupValidation> {
  return source.kind === 'server'
    ? api.inspectBackup(source.name)
    : api.inspectBackupUpload(source.file);
}

function restore(source: RestoreSource): Promise<RestoreResult> {
  return source.kind === 'server'
    ? api.restoreBackup(source.name)
    : api.restoreBackupUpload(source.file);
}

function messageOf(e: unknown, fallback: string): string {
  return e instanceof Error ? e.message : fallback;
}

/** @param onRestored 復元が終わった後に呼ぶ（一覧の再取得用。直前の控えが増えている） */
export function useBackupRestore(onRestored?: () => void): UseBackupRestoreReturn {
  const [step, setStep] = useState<RestoreStep>({ status: 'idle' });

  const begin = useCallback(async (source: RestoreSource) => {
    setStep({ status: 'inspecting', source });
    try {
      setStep({ status: 'confirm', source, validation: await inspect(source) });
    } catch (e) {
      setStep({ status: 'error', source, message: messageOf(e, '検査に失敗しました') });
    }
  }, []);

  const confirm = useCallback(async () => {
    if (step.status !== 'confirm' || !step.validation.ok) return;
    const { source } = step;
    setStep({ status: 'restoring', source });
    try {
      const result = await restore(source);
      setStep({ status: 'done', source, result });
      onRestored?.();
    } catch (e) {
      setStep({ status: 'error', source, message: messageOf(e, '復元に失敗しました') });
    }
  }, [step, onRestored]);

  const cancel = useCallback(() => {
    // 実行中に閉じても止められない（サーバーは差し替えを続ける）。結果を見せるまで開けておく
    if (step.status === 'restoring') return;
    setStep({ status: 'idle' });
  }, [step.status]);

  return { step, begin, confirm, cancel };
}
