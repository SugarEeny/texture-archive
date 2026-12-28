import { useEffect, useEffectEvent, useState } from 'react';
import { api } from '../services/api';
import type { BookmarkCarryPreviewBody } from '../services/api/bookmarkCarryApi';
import type { BookmarkCarryState } from '../components/edit-content/confirm/ConfirmBookmarkCarry';

interface Params {
  contentId: number;
  /** 再構築の変更がある（hasRebuildChanges）。無ければ取りに行かない */
  enabled: boolean;
  /** 取りに行く瞬間の body（毎回組み直されても取り直さないよう、effect の依存には入れない） */
  getBody: () => BookmarkCarryPreviewBody;
}

/**
 * 確認モーダルの「ブックマークの行方」を 1 回だけ取る。モーダルが開いている間（このフックを呼ぶ中身が
 * 描かれている間）だけ有効で、閉じれば捨て、開き直せば取り直す。失敗しても確定は止めない
 *
 * 依存: api.getBookmarkCarryPreview / 返す state は ConfirmBookmarkCarry の props と同じ形
 * 返す show = 部品を出すか（取得中・失敗は出す。ブックマークが 0 件なら出さない）
 */
export function useBookmarkCarryPreview({ contentId, enabled, getBody }: Params): {
  state: BookmarkCarryState | null;
  show: boolean;
} {
  const [state, setState] = useState<BookmarkCarryState>('loading');
  const body = useEffectEvent(getBody);

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    api.getBookmarkCarryPreview(contentId, body()).then(
      (data) => {
        if (!cancelled) setState({ data });
      },
      () => {
        if (!cancelled) setState('error');
      }
    );
    return () => {
      cancelled = true;
    };
  }, [contentId, enabled]);

  if (!enabled) return { state: null, show: false };
  const empty =
    typeof state === 'object' &&
    [state.data.counts, state.data.others].every((c) => c.keep + c.match + c.delete === 0);
  return { state, show: !empty };
}
