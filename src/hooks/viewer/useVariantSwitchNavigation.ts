/**
 * バリアント切り替え時の履歴管理付きナビゲーションフック。
 *
 * 責務:
 *   バリアント選択 → モーダルクローズ → useBrowserBackDismiss（modalHistoryStack）が
 *   microtask 後に history.go(-1) で巻き戻す → その popstate を合図に navigate(replace) を実行し、
 *   本体エントリをバリアントエントリで置き換える。
 *   これにより「バリアント選択後に戻る = 詳細ページへ」となり、
 *   前の作品に戻ってしまう問題を防ぐ。
 *
 * 利用元: ContentsReadPage (ViewerBody) / 動画・音声・文章の各オーケストレータ / ギャラリーの差分タブ
 *
 * 依存:
 *   useNavigate (react-router-dom)
 *   window.addEventListener / removeEventListener (popstate)
 *
 * 注意:
 *   - popstate リスナは一回限り（done フラグで冪等化）。
 *   - closeModal 呼出後に modalHistoryStack が history.go を行わない場合
 *     （モーダルが登録されていない等）は popstate が発火せず navigate も呼ばれない。
 *     巻き戻しの go は microtask 遅延なので、popstate は closeModal の同期処理の後に届く。
 *     実用上、モーダルが open の状態で selectVariant を呼ぶため問題は発生しない。
 *     **モーダルを開いていない経路（フィルムストリップ等）ではこのフックを使わず、直接 navigate する。**
 *   - 第 2 引数の opts で切替先の開始位置（`?page=` 等）を渡せる。差分タブから別バリアントの
 *     該当ページへ飛ぶために足した。省略時は従来どおり先頭（+ 着地補正）。
 */
import { useNavigate } from 'react-router-dom';
import { useCallback, useRef } from 'react';
import { buildViewerUrl, type ViewerUrlOptions } from '../../utils/viewerUrl';

export function useVariantSwitchNavigation(
  closeModal: () => void
): (id: number, opts?: ViewerUrlOptions) => void {
  const navigate = useNavigate();
  const closeModalRef = useRef(closeModal);
  closeModalRef.current = closeModal;

  return useCallback(
    (id: number, opts?: ViewerUrlOptions) => {
      let done = false;
      const handler = () => {
        if (done) return;
        done = true;
        window.removeEventListener('popstate', handler);
        navigate(buildViewerUrl(id, opts), { replace: true });
      };
      window.addEventListener('popstate', handler);
      closeModalRef.current();
    },
    [navigate]
  );
}
