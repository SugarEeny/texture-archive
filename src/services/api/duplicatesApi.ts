import { apiFetch, ApiError } from '../apiFetch';
import { API_BASE } from './http';
import type { FingerprintStatus, TaskSnapshot } from '../../types/backgroundTasks';
import type {
  DuplicateAdoption,
  DuplicateDismissalResult,
  DuplicateDismissal,
  DuplicateFileSourcePreview,
  DuplicateFileSourceResult,
  DuplicateMergePreview,
  DuplicateMergeResult,
  DuplicateScanResponse,
  DuplicateTransferChoice
} from '../../types/duplicates';

/** 実体を寄せる操作の宛先。borrower が実体を捨てて lender を参照する側 */
export interface DuplicateFileSourceTarget {
  borrowerId: number;
  lenderId: number;
}

/**
 * 実体を寄せる本実行の入力。進捗としおりの扱いは**既定値を持たせず必ず明示する**
 * （A の 3 番目のファイルと B の 3 番目が同じ中身とは限らないため。サーバの
 * `fileSourceApplySchema` も既定を持たない）。
 */
export interface DuplicateFileSourceInput extends DuplicateFileSourceTarget {
  progress: DuplicateTransferChoice;
  bookmarks: DuplicateTransferChoice;
}

/** 統合の宛先。drop 側が完全に削除される */
export interface DuplicateMergeTarget {
  keepId: number;
  dropId: number;
}

export interface DuplicateMergeInput extends DuplicateMergeTarget {
  /** 項目キー → どちらを採るか。指定の無い項目は残す側の値を保つ */
  adopt: DuplicateAdoption;
}

/** 走査する種別。1 つ以上を明示する（既定で全部にしない） */
export type FingerprintBackfillKind = 'image' | 'video' | 'audio';

/**
 * 重複整理の API。
 *
 * スキャンは毎回サーバで索引から組み直すので結果はキャッシュしない
 * （作品を編集・削除すると陳腐化するため）。永続するのは却下の記録だけ。
 * エンドポイントが `/contents/` 配下に無いのはサーバ側の事情
 * （`server/routes/duplicates.ts` の冒頭コメント参照）。
 */
export interface DuplicatesApi {
  /**
   * 指紋の計算状況。**候補 0 件の理由が「重複が無い」なのか「まだ計算していない」
   * なのかは、この件数を見ないと区別できない**
   */
  getFingerprintStatus: () => Promise<FingerprintStatus>;
  /**
   * 指紋の全件走査を始める。即座に返り、走査はサーバ側で続く（進捗は
   * `backgroundTasksApi` 側）。既に走っていれば 409。
   */
  startFingerprintBackfill: (kinds: FingerprintBackfillKind[]) => Promise<TaskSnapshot>;
  /**
   * 重複候補をスキャンする。件数が多く時間がかかるので `signal` で打ち切れる。
   * `limit` はサーバ側で 500 に丸められ、未指定は 100。
   */
  scanDuplicates: (opts?: {
    limit?: number;
    signal?: AbortSignal;
  }) => Promise<DuplicateScanResponse>;
  /** 却下済みペアの一覧。新しい順 */
  getDuplicateDismissals: () => Promise<DuplicateDismissal[]>;
  /** 却下を登録する。既に却下済みでも成功する（upsert）。id の順序はサーバ側で正規化される */
  dismissDuplicatePair: (
    contentIdA: number,
    contentIdB: number
  ) => Promise<DuplicateDismissalResult>;
  /** 却下を取り消して候補に戻す。記録が無ければ 404 */
  undismissDuplicatePair: (contentIdA: number, contentIdB: number) => Promise<void>;
  /**
   * 実体を寄せる下見。**通らない組み合わせでも 200 + `ok: false` + `message`** が返る
   * （例外にしないのは、画面が理由をそのまま出せるようにするため）。
   */
  previewDuplicateFileSource: (
    input: DuplicateFileSourceTarget
  ) => Promise<DuplicateFileSourcePreview>;
  /** 実体を寄せる本実行。下見と同じ検証に落ちると 409 */
  applyDuplicateFileSource: (input: DuplicateFileSourceInput) => Promise<DuplicateFileSourceResult>;
  /** 統合の下見。通らない組み合わせでも 200 + `ok: false` + `message` */
  previewDuplicateMerge: (input: DuplicateMergeTarget) => Promise<DuplicateMergePreview>;
  /** 統合の本実行。下見と同じ検証に落ちると 409 */
  applyDuplicateMerge: (input: DuplicateMergeInput) => Promise<DuplicateMergeResult>;
}

/** POST + JSON body の定型。破壊的な操作しか無いので GET 用のヘルパは作らない */
async function postJson<T>(path: string, body: unknown, fallback: string): Promise<T> {
  const r = await apiFetch(`${API_BASE}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  });
  if (!r.ok) throw await toApiError(r, fallback);
  return r.json();
}

/**
 * サーバの日本語メッセージ（`{ error: '…' }`）をそのまま拾う。落ちたら汎用文言に倒す。
 * **status は必ず載せる** — 呼び出し側が 404（記録が消えていた）や 400 を
 * 文言マッチ無しで分岐できるようにするため（docs/lessons.md）。
 */
async function toApiError(r: Response, fallback: string): Promise<ApiError> {
  const body: unknown = await r.json().catch(() => null);
  const message =
    body && typeof body === 'object' && typeof (body as { error?: unknown }).error === 'string'
      ? (body as { error: string }).error
      : fallback;
  return new ApiError(r.status, message, body ?? undefined);
}

export const duplicatesApi: DuplicatesApi = {
  getFingerprintStatus: async () => {
    const r = await apiFetch(`${API_BASE}/duplicates/fingerprint-status`);
    if (!r.ok) throw await toApiError(r, 'ハッシュ計算の状況の取得に失敗しました');
    return r.json();
  },

  startFingerprintBackfill: async (kinds) => {
    const body: { task: TaskSnapshot } = await postJson(
      '/duplicates/backfill',
      { kinds },
      'ハッシュ計算を開始できませんでした'
    );
    return body.task;
  },

  scanDuplicates: async (opts) => {
    const params = new URLSearchParams();
    if (opts?.limit !== undefined) params.set('limit', String(opts.limit));
    const query = params.toString();
    const r = await apiFetch(`${API_BASE}/duplicates${query ? `?${query}` : ''}`, {
      signal: opts?.signal
    });
    if (!r.ok) throw await toApiError(r, '重複候補の取得に失敗しました');
    return r.json();
  },

  getDuplicateDismissals: async () => {
    const r = await apiFetch(`${API_BASE}/duplicates/dismissals`);
    if (!r.ok) throw await toApiError(r, '却下一覧の取得に失敗しました');
    const body: { dismissals: DuplicateDismissal[] } = await r.json();
    return body.dismissals;
  },

  dismissDuplicatePair: async (contentIdA, contentIdB) => {
    const r = await apiFetch(`${API_BASE}/duplicates/dismissals`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ contentIdA, contentIdB })
    });
    if (!r.ok) throw await toApiError(r, '却下の登録に失敗しました');
    return r.json();
  },

  undismissDuplicatePair: async (contentIdA, contentIdB) => {
    const r = await apiFetch(`${API_BASE}/duplicates/dismissals/${contentIdA}/${contentIdB}`, {
      method: 'DELETE'
    });
    if (!r.ok) throw await toApiError(r, '却下の取り消しに失敗しました');
  },

  previewDuplicateFileSource: (input) =>
    postJson('/duplicates/file-source/preview', input, '実体を寄せる下見に失敗しました'),

  applyDuplicateFileSource: (input) =>
    postJson('/duplicates/file-source', input, '実体を寄せる処理に失敗しました'),

  previewDuplicateMerge: (input) =>
    postJson('/duplicates/merge/preview', input, '統合の下見に失敗しました'),

  applyDuplicateMerge: (input) => postJson('/duplicates/merge', input, '統合に失敗しました')
};
