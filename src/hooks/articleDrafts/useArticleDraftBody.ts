import { useEffect, useState } from 'react';
import { api } from '../../services/api';
import { articleFormFromMeta, type ArticleFormState } from '../../utils/articleForm';
import { useArticleDraftsList } from '../../contexts/ArticleDraftsContext';
import { logger } from '../../utils/logger';

export type ArticleDraftBodyStatus = 'ready' | 'loading' | 'failed';

/**
 * 選択中の下書きが未読み込みの既存記事なら、本文（とメタ）を 1 件だけ取得して下書きへ入れる。
 * - 子の記事: 本文（`.md`）と作品のメタ（label / url / 公開日時）を並べて取る
 * - 本体の記事（articleId が作品自身）: 本文だけ。メタは作品のものなので欄に入れない
 * - `.md` がまだ無い（404）なら空の本文として読み込み済みにする
 * 切り替え・アンマウントで古い応答は捨てる（前の記事の本文が別の下書きへ入らない）。
 * 失敗したら 'failed'。retry で取り直せる。
 * contentId が undefined（追加ページ）なら何も取得しない。
 */
async function loadForm(articleId: number, isMain: boolean): Promise<ArticleFormState> {
  if (isMain) return articleFormFromMeta((await api.getArticleBody(articleId)) ?? '');
  const [body, meta] = await Promise.all([
    api.getArticleBody(articleId),
    api.getContent(articleId)
  ]);
  return articleFormFromMeta(body ?? '', meta);
}

export function useArticleDraftBody(contentId: number | undefined): {
  status: ArticleDraftBodyStatus;
  retry: () => void;
} {
  const { items, activeKey, actions } = useArticleDraftsList();
  const active = items.find((i) => i.key === activeKey);
  const articleId = active && !active.loaded ? active.articleId : null;
  const needsLoad = contentId !== undefined && articleId !== null && activeKey !== null;

  // 失敗は「どの下書きで・何回目の試行か」で覚える（別の下書きへ移れば自然に消える）
  const [failed, setFailed] = useState<{ key: string; attempt: number } | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (contentId === undefined || activeKey === null || articleId === null) return;
    let cancelled = false;
    loadForm(articleId, articleId === contentId)
      .then((form) => {
        if (!cancelled) actions.loaded(activeKey, form);
      })
      .catch((e: unknown) => {
        logger.warn('useArticleDraftBody', '記事の本文を取得できませんでした', {
          articleId,
          error: e instanceof Error ? e.message : String(e)
        });
        if (!cancelled) setFailed({ key: activeKey, attempt });
      });
    return () => {
      cancelled = true;
    };
  }, [activeKey, articleId, contentId, attempt, actions]);

  const hasFailed = failed !== null && failed.key === activeKey && failed.attempt === attempt;
  const status: ArticleDraftBodyStatus = !needsLoad ? 'ready' : hasFailed ? 'failed' : 'loading';
  return { status, retry: () => setAttempt((n) => n + 1) };
}
