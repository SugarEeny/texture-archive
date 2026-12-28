import { Fragment, useCallback, useState, type ReactNode } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { AddPageResetContext } from '../../contexts/AddPageResetContext';

/**
 * 追加ページを包み、reset() で子を key ごと作り直す（再マウント）。
 * フォーム・ファイルスロット・記事の下書き・採録・引き継ぎ候補を漏れなく初期化するため、
 * ページ単位で個別にリセットを書かずマウントし直す
 */
export function AddPageResetBoundary({ children }: { children: ReactNode }) {
  const [generation, setGeneration] = useState(0);
  const navigate = useNavigate();
  const { pathname, search } = useLocation();
  const reset = useCallback(() => {
    // 未取り込みの ?collected= が残っていると、作り直した先で同じ採録を読み直すので剥がす
    if (search) navigate({ pathname, search: '' }, { replace: true });
    setGeneration((n) => n + 1);
  }, [navigate, pathname, search]);
  return (
    <AddPageResetContext.Provider value={reset}>
      <Fragment key={generation}>{children}</Fragment>
    </AddPageResetContext.Provider>
  );
}
