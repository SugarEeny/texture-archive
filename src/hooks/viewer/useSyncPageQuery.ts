/**
 * 責務: 現在ページを URL の `?page=` に写す（1 ページ目はクエリを消す）。state が正で URL は写し
 * 利用元: useViewerOrchestrator
 * 依存: react-router の useSearchParams
 * 注意: 依存に searchParams を含め、URL 側が古い値へ変わっても現在ページで書き直す。
 *       着地補正（useLandingCorrection）では暫定の先頭を URL へ書く navigate が遅れて着く間に
 *       GOTO が走り、現在ページだけを依存にしていた頃は古い params と比べて何もせず、URL だけ
 *       暫定の値で止まっていた（再読み込みで違うページに着く）。書き直しは replace で履歴を増やさない。
 *       書き直した結果は自分と一致するので、次の実行では何もせず止まる（ループしない）
 *       contentId を渡すと、URL のパスが自分の作品（`/contents/:id/`）でない間は何も書かない。
 *       別バリアントへ `?page=N` 付きで遷移した直後、まだアンマウントされていない旧ビューアーの
 *       この effect が新しい URL の page を自分の現在ページで上書きするのを防ぐ
 *       （親の `useContentDetail` が isLoading を立てるより子の effect が先に走る）
 */
import { useEffect } from 'react';
import { useLocation, useSearchParams } from 'react-router-dom';

export function useSyncPageQuery(currentPage: number, contentId?: number) {
  const [searchParams, setSearchParams] = useSearchParams();
  const { pathname } = useLocation();
  useEffect(() => {
    if (contentId != null && !pathname.startsWith(`/contents/${contentId}/`)) return;
    const next = new URLSearchParams(searchParams);
    if (currentPage <= 1) {
      next.delete('page');
    } else {
      next.set('page', String(currentPage));
    }
    if (next.toString() !== searchParams.toString()) {
      setSearchParams(next, { replace: true });
    }
  }, [currentPage, contentId, pathname, searchParams, setSearchParams]);
}
