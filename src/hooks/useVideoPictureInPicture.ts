/**
 * 責務: ネイティブ Picture-in-Picture の状態購読と開始/終了操作を提供する薄いラッパー。
 *       標準 API (requestPictureInPicture/exitPictureInPicture) と iOS Safari 独自の
 *       webkitSetPresentationMode を機能検出で吸収し、呼び出し側には単一の API を見せる。
 *       webkitSetPresentationMode が存在する場合は標準 API より優先する。iOS Safari は
 *       document.pictureInPictureEnabled / video.requestPictureInPicture が存在していても
 *       実際に呼ぶと `NotSupportedError: The video element does not support the
 *       Picture-in-Picture mode.` で失敗する既知の WebKit の癖があり、確実に動くのは
 *       webkit 版 API のため（実機検証で確認）。
 * 利用元: PersistentVideoContext
 * 依存: HTMLVideoElement の PiP イベント（enterpictureinpicture / leavepictureinpicture /
 *       webkitpresentationmodechanged）/ utils/pip.ts の canUsePiP
 * 注意: active は PiP の実イベントのみを単一情報源とする（requestPictureInPicture の
 *       resolve では判定しない）。pending は enter/exit 要求中（gesture 起点の
 *       requestPictureInPicture が非同期で解決するまでの間）を表す。
 *       videoRef.current が null のときの toggle/exit は no-op（例外を投げない）。
 *       requestPictureInPicture/exitPictureInPicture の reject（iOS の一部環境や
 *       transient activation 欠如等）は握りつぶし logger.warn に記録する。呼び出し側
 *       （ボタンの onClick・離脱時の自動 PiP）が個別に catch しなくても安全に呼べる。
 *       error は失敗内容を画面表示するための文字列（Web Inspector が使えない実機での
 *       デバッグ用）。次回の enter/exit 試行開始時にクリアされる。
 *       戻り値オブジェクトは useMemo で参照安定化している。この参照安定は
 *       VideoSessionContext（PersistentVideoProvider の sessionValue useMemo）の前提であり、
 *       毎レンダー新オブジェクトを返すと低頻度 Context が timeupdate ごとに更新されてしまう。
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { RefObject } from 'react';
import { canUsePiP } from '../utils/pip';
import { logger } from '../utils/logger';

type WebkitVideoElement = HTMLVideoElement & {
  webkitPresentationMode?: 'inline' | 'picture-in-picture' | 'fullscreen';
  webkitSetPresentationMode?: (mode: 'inline' | 'picture-in-picture' | 'fullscreen') => void;
};

export interface VideoPictureInPicture {
  supported: boolean;
  active: boolean;
  pending: boolean;
  error: string | null;
  toggle: () => Promise<void>;
  exit: () => Promise<void>;
  dismissError: () => void;
}

function hasWebkitApi(v: HTMLVideoElement): boolean {
  return typeof (v as WebkitVideoElement).webkitSetPresentationMode === 'function';
}

function formatError(err: unknown): string {
  return err instanceof Error ? `${err.name}: ${err.message}` : String(err);
}

export function useVideoPictureInPicture(
  videoRef: RefObject<HTMLVideoElement | null>,
  onLeave: () => void
): VideoPictureInPicture {
  const supported = useMemo(() => canUsePiP(), []);
  const [active, setActive] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const onLeaveRef = useRef(onLeave);
  onLeaveRef.current = onLeave;

  useEffect(() => {
    const v = videoRef.current;
    if (!v) return;

    const onEnter = () => setActive(true);
    const onLeavePip = () => {
      setActive(false);
      onLeaveRef.current();
    };
    const onWebkitChange = () => {
      const isPip = (v as WebkitVideoElement).webkitPresentationMode === 'picture-in-picture';
      setActive(isPip);
      if (!isPip) onLeaveRef.current();
    };

    v.addEventListener('enterpictureinpicture', onEnter);
    v.addEventListener('leavepictureinpicture', onLeavePip);
    v.addEventListener('webkitpresentationmodechanged', onWebkitChange);

    return () => {
      v.removeEventListener('enterpictureinpicture', onEnter);
      v.removeEventListener('leavepictureinpicture', onLeavePip);
      v.removeEventListener('webkitpresentationmodechanged', onWebkitChange);
    };
  }, [videoRef]);

  const enter = useCallback(async () => {
    const v = videoRef.current;
    if (!v) return;
    setPending(true);
    setError(null);
    try {
      if (hasWebkitApi(v)) {
        (v as WebkitVideoElement).webkitSetPresentationMode?.('picture-in-picture');
      } else {
        await v.requestPictureInPicture();
      }
    } catch (err) {
      logger.warn('useVideoPictureInPicture', 'PiP 開始に失敗', { err });
      setError(formatError(err));
    } finally {
      setPending(false);
    }
  }, [videoRef]);

  const exit = useCallback(async () => {
    const v = videoRef.current;
    if (!v) return;
    setPending(true);
    setError(null);
    try {
      if (hasWebkitApi(v)) {
        (v as WebkitVideoElement).webkitSetPresentationMode?.('inline');
      } else if (document.pictureInPictureElement) {
        await document.exitPictureInPicture();
      }
    } catch (err) {
      logger.warn('useVideoPictureInPicture', 'PiP 終了に失敗', { err });
      setError(formatError(err));
    } finally {
      setPending(false);
    }
  }, [videoRef]);

  const toggle = useCallback(async () => {
    if (active) await exit();
    else await enter();
  }, [active, enter, exit]);

  const dismissError = useCallback(() => setError(null), []);

  return useMemo(
    () => ({ supported, active, pending, error, toggle, exit, dismissError }),
    [supported, active, pending, error, toggle, exit, dismissError]
  );
}
