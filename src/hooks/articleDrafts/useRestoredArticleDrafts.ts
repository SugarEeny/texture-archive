import { useEffect, useState } from 'react';
import { useAddFormCarryover } from '../../contexts/AddFormCarryoverContext';

/**
 * 持ち越された記事の下書きを受ける（追加ページの Shell の外側で 1 度だけ使う）。
 * 初期化では**読むだけ**（lazy useState の中で消費すると StrictMode の二重実行で失われる）。
 * 消すのは effect。useState の値は StrictMode の再マウントでも保たれるので、一度しか受けない
 */
export function useRestoredArticleDrafts() {
  const { peekArticleDrafts, clearArticleDrafts } = useAddFormCarryover();
  const [restored] = useState(() => peekArticleDrafts() ?? undefined);
  useEffect(() => {
    clearArticleDrafts();
  }, [clearArticleDrafts]);
  return restored;
}
