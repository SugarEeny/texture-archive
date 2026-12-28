import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useArticleDraftsList } from '../../contexts/ArticleDraftsContext';

export const ARTICLE_PARAM = 'article';

type ArticleParam = { present: false } | { present: true; target: number | 'new' | null };

/** `?article=<記事 id>` / `?article=new`。それ以外の値は無効（target = null） */
export function readArticleParam(params: URLSearchParams): ArticleParam {
  const raw = params.get(ARTICLE_PARAM);
  if (raw === null) return { present: false };
  if (raw === 'new') return { present: true, target: 'new' };
  const id = /^[1-9]\d*$/.test(raw) ? Number(raw) : NaN;
  return { present: true, target: Number.isSafeInteger(id) ? id : null };
}

/**
 * 編集ページを開いたとき、`?article=` の指定で記事タブを開く（一度だけ）。
 * - `<id>`: 記事タブを開き、その下書きを選ぶ。既存記事の seed（Provider の初期化）より後に効く。無ければ無視
 * - `new`: 新しい下書き（child）を作って記事タブを開く
 * 呼び出し元: components/edit-content/useEditShellArticleWiring.tsx。URL は buildContentEditUrl が作る。
 * 処理したらクエリを replace で剥がす（再読み込み・戻るで同じ処理が走らない）。
 */
export function useOpenArticleFromParam(openTab: (key?: string) => void) {
  const [searchParams, setSearchParams] = useSearchParams();
  const { items, actions } = useArticleDraftsList();
  const [requested] = useState(() => readArticleParam(searchParams));
  const handled = useRef(false);

  useEffect(() => {
    if (handled.current || !requested.present) return;
    handled.current = true;
    const { target } = requested;
    if (target === 'new') openTab(actions.add('child'));
    else if (target !== null) {
      const hit = items.find((i) => i.articleId === target);
      if (hit) openTab(hit.key);
    }
    setSearchParams(
      (prev) => {
        if (!prev.has(ARTICLE_PARAM)) return prev;
        const next = new URLSearchParams(prev);
        next.delete(ARTICLE_PARAM);
        return next;
      },
      { replace: true }
    );
  }, [requested, items, actions, openTab, setSearchParams]);
}
