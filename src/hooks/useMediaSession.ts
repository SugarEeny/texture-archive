/**
 * 責務: OS/ブラウザのメディアコントロール（MediaSession API）へ再生中メディアのメタデータと
 *       再生操作ハンドラ（play/pause/previoustrack/nexttrack）を公開する。
 * 利用元: MediaSessionBridge（音声キュー / 動画セッションのどちらが所有するかを決める唯一の書き手）
 * 依存: navigator.mediaSession（未対応環境・jsdom では no-op）/ buildMediaArtwork
 * 注意: MediaSession はグローバルに 1 つしかないため、このフックの呼び出しもアプリ全体で 1 箇所に
 *       限ること（複数箇所から書くと effect 実行順に依存して metadata が消える）。
 *       v1 のアプリ内再生 UI はビューアーのみのため、ビューアー外での一時停止・トラック操作は
 *       この API 経由（OS のメディアキー・通知領域）が担う。ハンドラは ref 経由で最新を参照し、
 *       登録は key 変化時のみ行う。spec=null でメタデータとハンドラの両方を解除する
 *       （登録が残ると PiP ウィンドウの play/pause が別要素へ横取りされるため）。
 *       onPrev/onNext が null の対象（単一ファイルの動画等）では previoustrack/nexttrack を
 *       登録しない ＝ OS 側にトラック送りボタンを出さない。
 */
import { useEffect, useRef } from 'react';
import type { RefObject } from 'react';
import { buildMediaArtwork } from '../utils/mediaArtwork';

export interface MediaSessionSpec {
  /** 変化時のみメタデータ/ハンドラを貼り直すための識別子 */
  key: string;
  title: string;
  artist?: string;
  album?: string;
  artworkUrl: string | null;
  /** play/pause ハンドラの対象となる永続メディア要素 */
  elementRef: RefObject<HTMLMediaElement | null>;
  /** null なら previoustrack を登録しない */
  onPrev: (() => void) | null;
  /** null なら nexttrack を登録しない */
  onNext: (() => void) | null;
}

const ACTIONS: MediaSessionAction[] = ['play', 'pause', 'previoustrack', 'nexttrack'];

export function useMediaSession(spec: MediaSessionSpec | null): void {
  const specRef = useRef(spec);
  useEffect(() => {
    specRef.current = spec;
  });

  const key = spec?.key ?? null;
  // ハンドラ実体ではなく有無だけを依存に取る（毎レンダー新しい関数でも貼り直さない）
  const hasPrev = spec?.onPrev != null;
  const hasNext = spec?.onNext != null;

  useEffect(() => {
    const ms = navigator.mediaSession;
    if (!ms) return;
    const current = specRef.current;
    if (!current) {
      // メタデータだけでなくハンドラも解除する。登録が残っていると PiP ウィンドウや
      // OS メディアキーの play/pause が既に対象でなくなった要素へ横取りされる
      ms.metadata = null;
      ms.playbackState = 'none';
      for (const action of ACTIONS) ms.setActionHandler(action, null);
      return;
    }
    ms.metadata = new MediaMetadata({
      title: current.title,
      artist: current.artist ?? '',
      album: current.album ?? '',
      artwork: buildMediaArtwork(current.artworkUrl)
    });
    ms.setActionHandler('play', () => {
      void specRef.current?.elementRef.current?.play().catch(() => {});
    });
    ms.setActionHandler('pause', () => specRef.current?.elementRef.current?.pause());
    ms.setActionHandler('previoustrack', hasPrev ? () => specRef.current?.onPrev?.() : null);
    ms.setActionHandler('nexttrack', hasNext ? () => specRef.current?.onNext?.() : null);
  }, [key, hasPrev, hasNext]);

  // OS パネルの再生/一時停止表示を要素の実状態に追従させる。
  // 要素イベントを直接購読するため、高頻度更新の Player Context を購読しないで済む。
  useEffect(() => {
    const ms = navigator.mediaSession;
    const el = specRef.current?.elementRef.current;
    if (!ms || !el) return;
    const sync = () => {
      ms.playbackState = el.paused ? 'paused' : 'playing';
    };
    sync();
    el.addEventListener('play', sync);
    el.addEventListener('pause', sync);
    return () => {
      el.removeEventListener('play', sync);
      el.removeEventListener('pause', sync);
    };
  }, [key]);
}
