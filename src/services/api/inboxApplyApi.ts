import { apiFetch } from '../apiFetch';
import { API_BASE, toApiError } from './http';
import type {
  ApplyFilter,
  ApplyOptions,
  RowPlan
} from '../../../server/helpers/inbox/applyDtoTypes';

export type {
  ApplyFieldSwitches,
  ApplyFilter,
  ApplyOptions,
  PlanChange,
  RowPlan
} from '../../../server/helpers/inbox/applyDtoTypes';
export { ALL_FIELDS } from '../../../server/helpers/inbox/applyDtoTypes';

/**
 * バックグラウンドタスクの種類キー。`server/helpers/inbox/runApply.ts` の
 * `APPLY_TASK_ID` と同じ文字列（値そのものは変わらない定数）。
 *
 * あちらを値として import すると、`createImportBackup` 等 Prisma 依存のモジュール群を
 * バンドルへ引き込んでしまう。今回の担当範囲に `runApply.ts` の編集は含まれないため、
 * 値を複製して文字列で対応させる（ずれたら両方直す）。
 */
export const APPLY_TASK_ID = 'inbox-apply';

/**
 * 採録を既にある作品へまとめて反映する口。**計画は読むだけ・適用はバックグラウンドタスク**。
 *
 * 規則（何を入れてよいか）はサーバが取り込みダイアログと同じ純関数で判断するので、
 * 画面は計画を表示して実行を投げるだけ。ここに判断を持たせないこと。
 */
export interface ApplyPlanResponse {
  /** 対象の総数（全件）。rows はページ分だけ */
  total: number;
  offset: number;
  rows: RowPlan[];
}

export interface InboxApplyApi {
  getApplyPlan: (params: {
    filter: ApplyFilter;
    options: ApplyOptions;
    offset: number;
    limit: number;
  }) => Promise<ApplyPlanResponse>;
  startApply: (params: {
    filter: ApplyFilter;
    options: ApplyOptions;
    backup: boolean;
  }) => Promise<{ taskId: string }>;
}

const jsonInit = (body: unknown): RequestInit => ({
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body)
});

export const inboxApplyApi: InboxApplyApi = {
  getApplyPlan: async (params) => {
    const r = await apiFetch(`${API_BASE}/inbox/apply/plan`, jsonInit(params));
    if (!r.ok) throw await toApiError(r, '反映する内容を取得できませんでした');
    return r.json();
  },

  startApply: async (params) => {
    const r = await apiFetch(`${API_BASE}/inbox/apply`, jsonInit(params));
    if (!r.ok) throw await toApiError(r, '一括反映を開始できませんでした');
    return r.json();
  }
};
