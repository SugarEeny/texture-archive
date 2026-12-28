import { useEffect, useState } from 'react';
import { useArticleDraftsList } from '../../contexts/ArticleDraftsContext';
import type { MainArticleView } from '../add-content/main-article/MainArticleSegment';

/**
 * 編集ページで本体が記事のときの「情報 / 本文」（案 B-a）。
 * 本体の下書き（target: main、articleId = 作品自身）は Provider が作品の読み込み時に seed するので、
 * ここでは作らない。本文は「本文」を開いて下書きを選んだとき、エディタが 1 回だけ取得する（遅延読み込み）。
 * 本文必須の検証はしない（空にする保存はサーバーが 400 にし、既存の保存失敗の流れで出る）
 */
export function useEditMainArticle({
  isArticle,
  onMainTab
}: {
  /** 保存済みの作品形式が記事か（編集ページでは記事から別の形式へは変わらない） */
  isArticle: boolean;
  /** 本体のタブを選んでいて、子の記事のタブは開いていない */
  onMainTab: boolean;
}) {
  const { items, activeKey, actions } = useArticleDraftsList();
  const mainItem = items.find((i) => i.target === 'main');
  const mainKey = mainItem?.key ?? null;
  const [view, setView] = useState<MainArticleView>('info');
  const active = isArticle && mainKey !== null && onMainTab;

  // エディタは選択中の下書きを描くので、本体のタブを見ている間は本体の下書きを選んでおく
  useEffect(() => {
    if (active && activeKey !== mainKey) actions.select(mainKey);
  }, [active, activeKey, mainKey, actions]);

  const bodyActive = active && view === 'body';
  return {
    active,
    view,
    setView,
    bodyActive,
    /** エディタを描いてよい（本体の下書きが選択中） */
    bodyReady: bodyActive && activeKey === mainKey,
    bodyUnsaved: mainItem?.dirty ?? false
  };
}
