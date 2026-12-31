import { useCallback, useState } from 'react';
import { api } from '../services/api';
import { ApiError } from '../services/apiFetch';
import { triggerBlobDownload } from '../utils/triggerBlobDownload';
import { safeGetItem, safeSetItem } from '../utils/safeLocalStorage';
import type { MasterCsvExportProfile, MasterCsvKindId, MasterCsvPlanDto } from '../types/masterCsv';
import { MASTER_CSV_EXPORT_PROFILES } from '../types/masterCsv';

/**
 * CSV ダイアログの状態機械。
 *
 * `idle → previewing → previewed → applying → applied`。
 * **下見を通らないと取り込めない**（サーバー側でも baseline ヘッダーで機械強制されているが、
 * ボタンを押せてしまう UI にはしない）。
 *
 * ファイルを選び直したら plan を必ず捨てる。捨てないと「前のファイルの下見結果で
 * 新しいファイルを取り込む」ことになる。
 */

const PROFILE_KEY = 'masterCsv.exportProfile';

export type MasterCsvStatus = 'idle' | 'previewing' | 'previewed' | 'applying' | 'applied';

export interface UseMasterCsvReturn {
  status: MasterCsvStatus;
  file: File | null;
  plan: MasterCsvPlanDto | null;
  error: string | null;
  downloading: boolean;
  /** Excel 用 / その他ツール用。選択は覚える */
  exportProfile: MasterCsvExportProfile;
  setExportProfile: (profile: MasterCsvExportProfile) => void;
  /**
   * 取り込み前に DB のバックアップを取るか。**覚えない** —
   * 一度外した状態が残ると、安全網が黙って無効のままになる
   */
  withBackup: boolean;
  setWithBackup: (value: boolean) => void;
  canApply: boolean;
  /** `ids` を渡すとその行だけ、省略すると全件 */
  download: (ids?: readonly number[]) => Promise<void>;
  selectFile: (file: File | null) => void;
  preview: () => Promise<void>;
  apply: () => Promise<void>;
}

function loadProfile(): MasterCsvExportProfile {
  const saved = safeGetItem(PROFILE_KEY);
  return MASTER_CSV_EXPORT_PROFILES.find((p) => p === saved) ?? 'excel';
}

function messageOf(e: unknown, fallback: string): string {
  return e instanceof Error ? e.message : fallback;
}

export function useMasterCsv(
  kind: MasterCsvKindId,
  onImported?: () => void | Promise<void>
): UseMasterCsvReturn {
  const [status, setStatus] = useState<MasterCsvStatus>('idle');
  const [file, setFile] = useState<File | null>(null);
  const [plan, setPlan] = useState<MasterCsvPlanDto | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [downloading, setDownloading] = useState(false);
  const [exportProfile, setExportProfileState] = useState<MasterCsvExportProfile>(loadProfile);
  const [withBackup, setWithBackup] = useState(true);

  const setExportProfile = useCallback((profile: MasterCsvExportProfile) => {
    setExportProfileState(profile);
    safeSetItem(PROFILE_KEY, profile);
  }, []);

  const download = useCallback(
    async (ids?: readonly number[]) => {
      setError(null);
      setDownloading(true);
      try {
        const result = await api.downloadMasterCsv(kind, exportProfile, ids);
        triggerBlobDownload(result.blob, result.filename);
      } catch (e) {
        setError(messageOf(e, 'CSV の書き出しに失敗しました'));
      } finally {
        // finally に置くのが要点。失敗時に戻し忘れるとボタンが永久に disabled になる
        setDownloading(false);
      }
    },
    [kind, exportProfile]
  );

  const selectFile = useCallback((next: File | null) => {
    setFile(next);
    // 前のファイルの下見結果で新しいファイルを取り込ませない
    setPlan(null);
    setError(null);
    setStatus('idle');
  }, []);

  const preview = useCallback(async () => {
    if (!file) return;
    setError(null);
    setStatus('previewing');
    try {
      setPlan(await api.previewMasterCsvImport(kind, file));
      setStatus('previewed');
    } catch (e) {
      setPlan(null);
      setStatus('idle');
      setError(messageOf(e, '下見に失敗しました'));
    }
  }, [kind, file]);

  const apply = useCallback(async () => {
    if (!file || !plan) return;
    setError(null);
    setStatus('applying');
    try {
      const applied = await api.applyMasterCsvImport(kind, file, plan.baseline, {
        backup: withBackup
      });
      setPlan(applied);
      setStatus('applied');
      await onImported?.();
    } catch (e) {
      // 409 は「下見からやり直す」しかないので、plan を捨てて最初の状態へ戻す
      if (e instanceof ApiError && e.status === 409) {
        setPlan(null);
        setStatus('idle');
      } else {
        setStatus('previewed');
      }
      setError(messageOf(e, '取り込みに失敗しました'));
    }
  }, [kind, file, plan, withBackup, onImported]);

  return {
    status,
    file,
    plan,
    error,
    downloading,
    exportProfile,
    setExportProfile,
    withBackup,
    setWithBackup,
    // 差分が 0 件なら押させない（押しても何も起きないボタンを出さない）
    canApply:
      status === 'previewed' &&
      plan !== null &&
      plan.errors.length === 0 &&
      plan.diffs.length + plan.diffTruncated > 0,
    download,
    selectFile,
    preview,
    apply
  };
}
