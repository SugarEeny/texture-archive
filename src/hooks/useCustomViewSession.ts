import { useEffect, useEffectEvent } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useCustomViews } from './useCustomViews';
import { setContentsViewSource } from '../utils/contentsViewStore';

/**
 * URL の `view` に合わせて、作品一覧の表示設定のソースを切り替える（副作用の持ち主）。
 *
 * ビューを開いている間は表示設定がビュー由来になり、localStorage へは書かない。ビューを抜ける
 * （`view` が消える / ページを離れる）と端末ローカルの値へ戻す。素の /contents の見た目を
 * ビューが汚さないようにするための仕組みで、詳細は contentsViewStore の注意書きを参照。
 *
 * 適用は「ビューが変わったとき」と「一覧が読み込まれたとき」だけに限る。ビューの名前を変えた・
 * 更新した程度で再適用すると、ユーザーが編集中の未保存の表示設定を保存値で踏んでしまう。
 *
 * `view` が実在しない ID を指していたら URL から取り除く（削除済みのビューを開いたまま
 * リロードした場合の逃げ道。以後は素の一覧として振る舞う）。
 *
 * ContentsPage が1回だけ呼ぶこと（複数箇所で呼ぶとソースの取り合いになる）。
 */
export function useCustomViewSession(): void {
  const [searchParams, setSearchParams] = useSearchParams();
  const { views, isLoaded } = useCustomViews();
  const viewId = searchParams.get('view');

  const applyView = useEffectEvent(() => {
    const view = views.find((v) => v.id === viewId);
    if (view) {
      setContentsViewSource({ kind: 'view', value: view.view });
      return;
    }
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.delete('view');
        return next;
      },
      { replace: true }
    );
  });

  useEffect(() => {
    if (!viewId) {
      setContentsViewSource({ kind: 'local' });
      return;
    }
    // 一覧が届くまでは素の一覧として扱う（届いた時点でこの effect がもう一度走る）
    if (!isLoaded) return;
    applyView();
    return () => setContentsViewSource({ kind: 'local' });
  }, [viewId, isLoaded]);
}
