/**
 * 責務: ビューアー離脱の安全ガード。閉じる操作（X / ESC）と
 *       ブラウザ戻るボタンの両方で、直リンク（idx=0）のとき外部に離脱せず
 *       コンテンツ詳細ページへフォールバックする。通常遷移（idx>0）は従来どおり navigate(-1)。
 * 利用元: useViewerOrchestrator（画像） / useVideoViewerOrchestrator（動画）
 * 依存: useViewerClose（閉じる遷移の判定） / useNavigate (react-router-dom) /
 *       window.history / popstate イベント
 * 注意:
 *   - 閉じる遷移そのものの判定は useViewerClose に委譲する（エラー画面など番兵が不要な
 *     場所と共有するため）。本フックは popstate 介入を上乗せする役割に絞る。
 *   - 直リンク時（idx=0）のみブラウザ戻る介入として番兵 pushState を行う。
 *     番兵は冪等に保つ（既存の __viewerExitGuard があれば再 push しない）ため
 *     React StrictMode の mount→cleanup→mount 二重実行でも自己 popstate が発火しない。
 *   - cleanup はリスナー解除のみ。history.go(-1) は呼ばない
 *     （go(-1) が非同期 popstate を発生させ再マウント後のリスナに誤捕捉されるため）。
 *   - モーダルが開いている間の popstate は useBrowserBackDismiss に委譲するため
 *     isModalOpen ゲート（ref 経由）で二重発火を防ぐ。
 *   - ただし isModalOpen ゲートだけでは足りない: モーダルを閉じる操作では
 *     state が false になった「後」に modalHistoryStack の巻き戻し go（microtask 遅延）が popstate を投げるため、
 *     ゲートをすり抜ける。着地先が番兵エントリ（__viewerExitGuard が残っている）かどうかで
 *     「モーダルの巻き戻し」と「ユーザーの戻る」を見分ける。モーダルのエントリは番兵の state を
 *     spread して積まれる（__modalDepth を足すだけ）ので、巻き戻し先は常に番兵エントリになる。
 *   - SSR 安全のため window 参照は useEffect 内のみ。
 *   - onLeave（第3引数、省略可）: 実際に離脱する直前（navigate 呼び出し前）に呼ばれる。
 *     画像ビューアーは未指定のため挙動不変。動画は「viewer 離脱時（PiP 未使用時）」設定
 *     を見て自動 PiP に入るかを判断する用途で使う。ref 経由で読むため close の参照は
 *     onLeave の identity に関わらず安定する（useVideoKeyboard 等の再購読を避ける）。
 */
import { useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { useViewerClose } from './useViewerClose';

export function useViewerExitGuard(
  contentId: number,
  isModalOpen: boolean,
  onLeave?: () => void
): () => void {
  const navigate = useNavigate();
  const isModalOpenRef = useRef(isModalOpen);
  isModalOpenRef.current = isModalOpen;
  const onLeaveRef = useRef(onLeave);
  onLeaveRef.current = onLeave;

  const close = useViewerClose(`/contents/${contentId}`, onLeave);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const idx = (window.history.state as { idx?: number } | null)?.idx ?? 0;
    // 通常遷移（idx>0）では介入しない
    if (idx > 0) return;

    // 番兵は冪等に: 既に立っていれば再 push しない
    // （StrictMode 再マウント時に重複 push → go(-1) → 自己 popstate を避ける）
    if (!(history.state as Record<string, unknown> | null)?.__viewerExitGuard) {
      history.pushState({ ...(history.state as object | null), __viewerExitGuard: true }, '');
    }

    const handler = () => {
      // モーダルが開いているときは useBrowserBackDismiss に委譲
      if (isModalOpenRef.current) return;
      // modalHistoryStack が巻き戻し go した場合は「番兵エントリ」へ
      // 着地するため番兵フラグが残っている。ユーザーの戻るは番兵より前へ出るので
      // フラグが消える。これを見分けないとモーダルを閉じただけで離脱してしまう。
      // （isModalOpen は go(-1) の popstate が届く前に false へ落ちるため間に合わない）
      if ((history.state as Record<string, unknown> | null)?.__viewerExitGuard) return;
      onLeaveRef.current?.();
      navigate(`/contents/${contentId}`, { replace: true });
    };
    window.addEventListener('popstate', handler);

    // cleanup はリスナー解除のみ（history.go(-1) は呼ばない）
    return () => window.removeEventListener('popstate', handler);
  }, [navigate, contentId]);

  return close;
}
