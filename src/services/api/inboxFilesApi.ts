import { apiFetch } from '../apiFetch';
import { API_BASE, toApiError } from './http';
import { collectedFileUrl } from '../../utils/collected/collectedRoutes';
import type {
  CollectedFilesDetail,
  CollectedFilesStageResult
} from '../../../server/helpers/inbox/collectedDtoTypes';
import type { CollectedFileKind } from '../../../server/helpers/inbox/files/collectedFilesSchema';

// 応答の形はサーバ側の中立モジュールが持つ。**写さず import して再 export する**（inboxApi.ts と同じ流儀）
export type {
  CollectedFilesDetail,
  CollectedFilesStageResult,
  CollectedCompleteFileSetDetail,
  CollectedPendingFileSetDetail
} from '../../../server/helpers/inbox/collectedDtoTypes';

/** `POST /inbox/collected/:id/files/stage` の body */
export interface StageCollectedFilesInput {
  setId: number;
  contentId: number;
  slotIndex: number;
  /** 置き先スロットの作品形式。差分スロット（slotIndex > 0）では必須、本体では使われない */
  contentTypeId?: string;
}

/**
 * 採録に添えられた作品ファイル（束 = `CollectedFileSet`）の読み出しと、作品への取り込み。
 * 束そのもの（詳細 GET）は完了済み / 受信途中の要約を持つ `CollectedItem.fileSets` と違い、
 * ディスクまで読んだ内訳（届いたファイル・欠け・放置の印）を返す（`server/routes/inbox/files.ts`）。
 */
export interface InboxFilesApi {
  /** 束の詳細（完了済み・受信途中の両方。どちらも無ければ両方 null） */
  getCollectedFiles: (id: number) => Promise<CollectedFilesDetail>;
  /** 完了済み束の index 番目の配信 URL（`<img src>` / fetch の両方で使う。Cookie セッション専用） */
  /** kind を付けるとその種類の束。付けなければ代表の束 */
  buildCollectedFileUrl: (id: number, index: number, kind?: CollectedFileKind) => string;
  /** 完了済みの束を1つ捨てる（行ごと消す。取り込み済みでも捨てられる） */
  deleteCollectedFiles: (id: number, setId: number) => Promise<void>;
  /** 受信途中の束を破棄する（拡張が送信を諦めた時の後始末。無くても冪等に成功する） */
  /** kind を付けるとその種類の受信途中だけ。付けなければ全種類 */
  discardCollectedPendingFiles: (id: number, kind?: CollectedFileKind) => Promise<void>;
  /**
   * 完了済みの束を作品の staging スロットへ置く。同じ作品へ既に取り込み済みなら
   * 例外にせず `{ staged: 0, alreadyImported: true }` が返る（呼び出し側が finalize を飛ばせる）。
   * 別の作品へ既に取り込み済みなら 409（status 付きの `ApiError`）
   */
  stageCollectedFiles: (
    id: number,
    body: StageCollectedFilesInput
  ) => Promise<CollectedFilesStageResult>;
}

const jsonInit = (method: string, body: unknown): RequestInit => ({
  method,
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body)
});

export const inboxFilesApi: InboxFilesApi = {
  getCollectedFiles: async (id) => {
    const r = await apiFetch(`${API_BASE}/inbox/collected/${id}/files`);
    if (!r.ok) throw await toApiError(r, '作品ファイルの取得に失敗しました');
    return r.json();
  },

  buildCollectedFileUrl: (id, index, kind) => collectedFileUrl(id, index, kind),

  deleteCollectedFiles: async (id, setId) => {
    const r = await apiFetch(`${API_BASE}/inbox/collected/${id}/files?setId=${setId}`, {
      method: 'DELETE'
    });
    if (!r.ok) throw await toApiError(r, '作品ファイルの削除に失敗しました');
  },

  discardCollectedPendingFiles: async (id, kind) => {
    const query = kind ? `?kind=${kind}` : '';
    const r = await apiFetch(`${API_BASE}/inbox/collected/${id}/pending-files${query}`, {
      method: 'DELETE'
    });
    if (!r.ok) throw await toApiError(r, '受信途中の作品ファイルの破棄に失敗しました');
  },

  stageCollectedFiles: async (id, body) => {
    const r = await apiFetch(
      `${API_BASE}/inbox/collected/${id}/files/stage`,
      jsonInit('POST', body)
    );
    if (!r.ok) throw await toApiError(r, '作品ファイルの取り込みに失敗しました');
    return r.json();
  }
};
