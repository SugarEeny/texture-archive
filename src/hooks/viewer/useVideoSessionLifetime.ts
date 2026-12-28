import { useCallback, useEffect, useRef } from 'react';
import type { RefObject } from 'react';
import { isViewerPath } from '../../utils/routePredicates';
import { subscribeContentsDeleted } from '../../utils/contentDeletionBus';
import { loadLeaveBehavior } from './useVideoLeaveBehavior';

/**
 * 責務: 永続 `<video>` セッションを**いつ畳むか**を1箇所で決める。
 *       PersistentVideoProvider から切り出したもので**挙動は変えていない**。
 * 利用元: PersistentVideoProvider
 * 依存: isViewerPath（生存条件の単一情報源）/ subscribeContentsDeleted / PiP（引数で受け取る）/
 *       loadLeaveBehavior（離脱時の挙動。effect 実行時点の最新値を同期で読む）
 * 注意:
 *   - **セッションを殺す経路は3つある**。①ビューアー外へ出た（PiP でなければ。ただし離脱時の
 *     挙動が 'audio' なら閉じずに audioOnly の印を付けて残す）
 *     ②ビューアー外で PiP を閉じた ③ビューアー外で再生記述子が取れなくなった（audioOnly でも閉じる）。
 *   - audioOnly は effect の deps に必須。入れ忘れると印の付いたセッションが一覧内の移動で
 *     再評価されず閉じる（印が付く前の closure が残る）。
 *     散らすと「動画を音声だけで鳴らし続ける」等の例外を足すときに全部へ手を入れることになる。
 *   - `hasSession` は**真偽値で受け取る**。session オブジェクトを渡すと changeQuality の
 *     参照差し替え（同じ非 null を維持するだけの変化）で effect が再実行される。
 *   - **ref はこのフックで作らず引数で受け取る**（`src/hooks/viewer/**` は
 *     react-hooks/refs が scoped off だが、返り値に ref を含めない方針は揃える）。
 */
export interface VideoSessionLifetimeDeps {
  /** 現在のパス名。useLocation() を単一の情報源にする（window.location は使わない） */
  pathname: string;
  /**
   * 最新のパス名を持つ ref。**呼び出し側で作って渡す** — PiP の leave ハンドラが
   * useVideoPictureInPicture より前に同じ値を読む必要があり、ここで作ると
   * 呼び出し側がレンダー中に ref へ書く形になって react-hooks/refs に触れる
   */
  locationPathRef: RefObject<string>;
  hasSession: boolean;
  /**
   * 再生キューが開いたセッションか。**PiP の扱いだけを変える** —
   * キューが作品を跨いで前進すると viewer→viewer の遷移が起きるため、
   * 「viewer へ入り直した」判定で PiP を抜いてしまうと、利用者が自分で入れた
   * PiP が曲送りのたびに畳まれる
   */
  queueDriven: boolean;
  /** 音声のみで残しているセッションか。印付き後はビューアー外の移動で閉じない */
  audioOnly: boolean;
  /** 再生中作品の id。削除通知の照合に使う（セッションが無ければ null） */
  sessionContentId: number | null;
  /** 再生記述子の取得エラー */
  error: string | null;
  pipActive: boolean;
  pipPending: boolean;
  pipExit: () => void | Promise<void>;
  closeSession: () => void;
  /** セッションに「音声のみ」の印を付ける（離脱時の挙動が 'audio' のとき closeSession の代わり） */
  markAudioOnly: () => void;
}

export interface VideoSessionLifetime {
  /** PiP を抜けてからセッションを破棄する（ミニプレイヤーごと終了させる） */
  stopSession: () => void;
}

export function useVideoSessionLifetime({
  pathname,
  locationPathRef,
  hasSession,
  queueDriven,
  audioOnly,
  sessionContentId,
  error,
  pipActive,
  pipPending,
  pipExit,
  closeSession,
  markAudioOnly
}: VideoSessionLifetimeDeps): VideoSessionLifetime {
  // このルートに「今回の effect 実行で初めて」入ったかどうかを判定するための直前値。
  // pip.active 単独の変化（同じ viewer ページ上で PiP ボタンを押した等）では
  // このルートへの遷移とみなさない（さもないと exit が即座に呼ばれてしまう）。
  const prevPathRef = useRef(pathname);
  useEffect(() => {
    const isViewer = isViewerPath(pathname);
    const enteredThisPath = prevPathRef.current !== pathname;
    prevPathRef.current = pathname;

    if (isViewer) {
      // viewer への「遷移」で PiP 中だった場合のみコンテナへ復帰させる。
      // 同一 viewer ページに居続けたまま PiP に入った場合はここで exit しない。
      if (enteredThisPath && pipActive && !queueDriven) void pipExit();
    } else if (hasSession && !queueDriven && !pipActive && !pipPending) {
      // キュー駆動のセッションはここでは畳まない。**畳むのはキュー側の責任** —
      // 「次があるうちは音声のみで継続する」判断はキューにしか出来ず、
      // ここで一律に閉じるとビューアーを出た瞬間に列が途切れる（D7）
      // 音声のみの印が付いたセッションは閉じない（一覧内の移動で再評価されるため）。
      // 閉じる経路は PiP の D5 と記述子エラーが別に持つ
      if (audioOnly) return;
      if (loadLeaveBehavior() === 'audio') markAudioOnly();
      else closeSession();
    }
  }, [
    pathname,
    hasSession,
    queueDriven,
    audioOnly,
    pipActive,
    pipPending,
    pipExit,
    closeSession,
    markAudioOnly
  ]);

  // 再生中の作品が削除されたらセッションを破棄する（存在しないファイルを参照し続けないため）。
  // PiP 中でも exit させることでミニプレイヤーごと終了する。
  const stopSession = useCallback(() => {
    void pipExit();
    closeSession();
  }, [pipExit, closeSession]);

  useEffect(() => {
    if (sessionContentId === null) return;
    return subscribeContentsDeleted((ids) => {
      if (ids.includes(sessionContentId)) stopSession();
    });
  }, [sessionContentId, stopSession]);

  // ビューアー外（＝ミニプレイヤー表示中）で再生記述子が取れなくなったら終了する。
  // 削除済みコンテンツは 404 になるため、他タブ/他端末での削除もここで拾える。
  // ビューアー上のエラーは VideoViewerBody の表示に委ねるので何もしない。
  // **キュー駆動なら終了させない** — 1本の失敗で列全体が止まる。その項目だけ飛ばす
  // 判断はキュー側（usePlayQueueElementEvents）にある。
  useEffect(() => {
    if (!error || !hasSession || queueDriven || isViewerPath(locationPathRef.current)) return;
    stopSession();
  }, [error, hasSession, queueDriven, stopSession, locationPathRef]);

  return { stopSession };
}
