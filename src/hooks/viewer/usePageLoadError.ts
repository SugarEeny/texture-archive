/**
 * 責務: ページ画像の `<img>` が読み込みに失敗したとき、同じ URL をサーバから取り直して
 *       失敗理由の文言を求める（`<img onerror>` はブラウザ側の情報が乏しく、理由を持たない）
 * 利用元: ViewerPageError（手順13-3予定。エラーカードの「理由」表示）
 * 依存: api.describePageLoadFailure（api.ts 経由。同じ URL に対して再取得し、成否と文言を返す）
 * 注意: src が変わるたび（前回の取得を AbortController で中断してから）取り直す。src が null の
 *       間は取得しない（表示するページが決まっていない／画像でない間の呼び出しを想定）。
 *       中断（AbortError）は無視する。effect のクロージャは呼び出し時点の src を握っているため、
 *       cancelled ガードがそのまま「鍵（url）が一致する結果だけを反映する」ことになる
 *       （src が変わった後に前の取得が解決しても、古い closure の cancelled は true なので捨てられる）
 */
import { useEffect, useState } from 'react';
import { api } from '../../services/api';
import { isAbortError } from '../../utils/abortError';

const FALLBACK_MESSAGE = 'この画像を読み込めませんでした';

export function usePageLoadError(src: string | null): { message: string | null } {
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- src が変わるたび前回の理由を捨てる
    setMessage(null);
    if (!src) return;

    let cancelled = false;
    const controller = new AbortController();

    api
      .describePageLoadFailure(src, controller.signal)
      .then((result) => {
        if (cancelled) return;
        setMessage(result);
      })
      .catch((error: unknown) => {
        if (cancelled || isAbortError(error)) return;
        // describePageLoadFailure は abort 以外を投げない設計だが、想定外の例外に備えて既定文言に倒す
        setMessage(FALLBACK_MESSAGE);
      });

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [src]);

  return { message };
}
