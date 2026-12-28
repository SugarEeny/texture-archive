import { apiFetch } from '../apiFetch';
import { API_BASE, toApiError } from './http';
import type {
  ComicInfoBulkStatus,
  ComicInfoBulkWriteInput,
  TaskSnapshot
} from '../../types/backgroundTasks';

/**
 * ComicInfo.xml の cbz への一括書き込み。
 *
 * 開始だけがここ（指紋の走査と同じく、開始はタスクごとの API）。進捗・中断・破棄は
 * `backgroundTasksApi` 側。どちらも admin 限定。
 */
export interface ComicInfoBulkApi {
  /** 対象の件数（候補 / 未書き込み / 書き込み済み）と、走る順の先頭数件の題名 */
  getComicInfoBulkStatus: () => Promise<ComicInfoBulkStatus>;
  /**
   * 一括書き込みを始める。即座に返り、書き込みはサーバ側で続く。既に走っていれば 409。
   * `limit` を省くと body に含めない（サーバの zod は strict なので undefined を送らない）。
   */
  startComicInfoBulkWrite: (input: ComicInfoBulkWriteInput) => Promise<TaskSnapshot>;
}

export const comicInfoBulkApi: ComicInfoBulkApi = {
  getComicInfoBulkStatus: async () => {
    const r = await apiFetch(`${API_BASE}/comic-info/bulk-write`);
    if (!r.ok) throw await toApiError(r, 'ComicInfo の対象件数の取得に失敗しました');
    return r.json();
  },

  startComicInfoBulkWrite: async (input) => {
    const body: Record<string, unknown> = {
      mode: input.mode,
      overwriteForeign: input.overwriteForeign
    };
    if (input.limit !== undefined) body.limit = input.limit;
    const r = await apiFetch(`${API_BASE}/comic-info/bulk-write`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    });
    if (!r.ok) throw await toApiError(r, 'ComicInfo の一括書き込みを開始できませんでした');
    const res: { task: TaskSnapshot } = await r.json();
    return res.task;
  }
};
