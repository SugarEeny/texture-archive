/**
 * 責務: ファイル一覧モーダルからのファイル切替時に履歴を正しく管理するフック。
 *       モーダルを先に閉じて useBrowserBackDismiss（modalHistoryStack）の巻き戻し go を発火させ、
 *       その popstate を合図に navigate(replace) を 1 回実行する。
 *       これにより「ファイル切替後に戻る = ビューアーを開く前のページへ」となる。
 * 利用元: useVideoViewerOrchestrator → VideoViewerBody → ViewerListModal ギャラリー（onSelectFile）
 * 依存: useNavigate (react-router-dom) / popstate イベント
 * 注意:
 *   - popstate リスナは一回限り（done フラグで冪等化）。
 *   - closeModal 呼出後に modalHistoryStack が history.go を行わない場合
 *     （モーダルが登録されていない等）は popstate が発火せず navigate も呼ばれない。
 *     実用上、モーダルが open 中に selectFile を呼ぶため問題は発生しない。
 *   - URL は ?file=N&restart=1 固定（t は付与しない）。
 */
import { useNavigate } from 'react-router-dom';
import { useCallback, useRef } from 'react';
import { buildViewerUrl } from '../../utils/viewerUrl';

export function useVideoFileSwitchNavigation(
  contentId: number,
  closeModal: () => void
): (index: number) => void {
  const navigate = useNavigate();
  const closeModalRef = useRef(closeModal);
  closeModalRef.current = closeModal;

  return useCallback(
    (index: number) => {
      let done = false;
      const handler = () => {
        if (done) return;
        done = true;
        window.removeEventListener('popstate', handler);
        navigate(buildViewerUrl(contentId, { file: index, restart: true }), { replace: true });
      };
      window.addEventListener('popstate', handler);
      closeModalRef.current();
    },
    [navigate, contentId]
  );
}
