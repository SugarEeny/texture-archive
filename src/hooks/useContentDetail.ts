import { useState, useEffect } from 'react';
import { ContentDetail } from '../types/ui';
import { api, registerPageVersion } from '../services/api';

/** 取得結果に「どの id の結果か」を同梱し、要求中の id と一致するものだけを外へ出す */
interface DetailState {
  id: number | undefined;
  content: ContentDetail | null;
  error: string | null;
}

const EMPTY: DetailState = { id: undefined, content: null, error: null };

/**
 * 作品詳細の取得。**要求した id と一致する content しか返さない**。
 *
 * `/contents/:id/view` は 1 つのページで受けるため、id が変わっても前の作品の content を
 * 1 レンダーでも返すと、子の effect（音声/動画オーケストレータ）が「古い作品 + 新しい URL」で
 * 走る（音楽ビューアーから戻るとキューが先頭へ飛んだ実バグ）。isLoading は state ではなく
 * 「id が指定されていて結果の id と不一致」から導出し、id 変更と同じレンダーで true にする。
 *
 * 一致判定は `Object.is`。`Number('abc')` の NaN でも固まらず、取得失敗をそのまま返す。
 * 古い id の応答は cancelled で捨てる（新しい応答の後に届くと結果の id が戻り、
 * 再取得のきっかけが無いまま読み込み中で固まるため）。
 *
 * `reloadKey` を進めると同じ id のまま取り直す（アップロードの完了など）。結果の id は変わらないので
 * 取り直しの間も今の content を返し、ページ全体を読み込み中にしない。
 */
export function useContentDetail(id: number | undefined, reloadKey = 0) {
  const [state, setState] = useState<DetailState>(EMPTY);

  useEffect(() => {
    if (id === undefined) return;
    let cancelled = false;
    api
      .getContent(id)
      .then((c) => {
        if (cancelled) return;
        // 取得完了時に版を登録 → ViewerBody の初回 render 前にキャッシュバスト URL が確定する
        registerPageVersion(c.id, c.updatedAt);
        setState({ id, content: c, error: null });
      })
      .catch((e: Error) => {
        if (cancelled) return;
        setState({ id, content: null, error: e.message });
      });
    return () => {
      cancelled = true;
    };
  }, [id, reloadKey]);

  const matched = Object.is(state.id, id);
  return {
    content: matched ? state.content : null,
    isLoading: id !== undefined && !matched,
    error: matched ? state.error : null
  };
}
