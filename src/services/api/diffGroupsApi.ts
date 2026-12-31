import { apiFetch } from '../apiFetch';
import { API_BASE, toApiError } from './http';
import type {
  DiffGroupScanInput,
  DiffGroupScanStatus,
  TaskSnapshot
} from '../../types/backgroundTasks';

/** 走査の開始結果。対象 0 件なら task が null（既に走っている場合は 409 になる） */
export interface DiffGroupScanStartResult {
  task: TaskSnapshot | null;
  targets: number;
}

/**
 * 差分グループの一括走査（管理者限定）。
 *
 * 1 作品単位の計算・手直しは `mediaApi`（`getDiffGroups` / `updateDiffGroups` /
 * `recomputeDiffGroups`）側。こちらは全件を対象にした状況把握と開始だけを持つ
 * （`comicInfoBulkApi` / `duplicatesApi` の指紋走査と同じ役割分担）。
 */
export interface DiffGroupsApi {
  /** 未計算・手直し済み・全体の件数 */
  getDiffGroupScanStatus: () => Promise<DiffGroupScanStatus>;
  /**
   * 走査を始める。即座に返り、走査はサーバ側で続く（進捗は `backgroundTasksApi` 側）。
   * 既に走っていれば 409。対象が 0 件なら `task: null` で 200 が返る。
   */
  startDiffGroupScan: (input?: DiffGroupScanInput) => Promise<DiffGroupScanStartResult>;
}

export const diffGroupsApi: DiffGroupsApi = {
  getDiffGroupScanStatus: async () => {
    const r = await apiFetch(`${API_BASE}/diff-groups/status`);
    if (!r.ok) throw await toApiError(r, '差分グループのスキャン状況の取得に失敗しました');
    return r.json();
  },

  startDiffGroupScan: async (input) => {
    const r = await apiFetch(`${API_BASE}/diff-groups/backfill`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input ?? {})
    });
    if (!r.ok) throw await toApiError(r, '差分グループのスキャンを開始できませんでした');
    return r.json();
  }
};
