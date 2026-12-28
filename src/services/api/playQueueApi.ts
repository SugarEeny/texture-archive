import { apiFetch } from '../apiFetch';
import { API_BASE, buildContentsQueryParams, type ContentsQueryParams } from './http';
import type { PlayQueueTrackDto } from '../../types/playlist';

export interface PlayQueueResponse {
  tracks: PlayQueueTrackDto[];
  /** 上限で打ち切ったか。true なら「上限まで入れた」旨をユーザーへ告げる */
  truncated: boolean;
  limit: number;
}

/**
 * 「今の絞り込み結果を再生」。
 *
 * クエリは一覧と**同じ組み立て関数**（buildContentsQueryParams）を通す。キーを二重定義すると
 * 画面の絞り込みと再生対象がずれる。ページングは付けない（サーバが先頭から上限まで返す）。
 */
export interface PlayQueueApi {
  getPlayQueue: (params?: ContentsQueryParams) => Promise<PlayQueueResponse>;
  /**
   * 「選んだ作品をキューに追加」用。ids で渡した順にトラックを展開する
   * （選択は画面の絞り込みを変えても残るため、サーバ側も絞り込みを一切見ない）。
   */
  getPlayQueueByIds: (ids: number[]) => Promise<PlayQueueResponse>;
}

export const playQueueApi: PlayQueueApi = {
  getPlayQueue: async (params) => {
    const q = buildContentsQueryParams(params);
    q.delete('page');
    q.delete('pageSize');
    const qs = q.toString();
    const r = await apiFetch(`${API_BASE}/contents/play-queue${qs ? `?${qs}` : ''}`);
    if (!r.ok) throw new Error('再生キューの取得に失敗しました');
    return r.json();
  },
  getPlayQueueByIds: async (ids) => {
    const r = await apiFetch(`${API_BASE}/contents/play-queue?ids=${ids.join(',')}`);
    if (!r.ok) throw new Error('再生キューの取得に失敗しました');
    return r.json();
  }
};
