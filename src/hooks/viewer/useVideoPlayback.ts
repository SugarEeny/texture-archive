import { useEffect, useRef, useState } from 'react';
import type HlsType from 'hls.js';
import type { RefObject } from 'react';
import { api } from '../../services/api';
import type { VideoClip, VideoPlaybackSource } from '../../types/video';
import { attachMseLoop, type StreamerFatalReason } from '../../utils/mseLoopStreamer';

// hls.js は初期バンドルから除外するため動的 import（モジュールレベルでキャッシュ）
let hlsModulePromise: Promise<typeof HlsType> | null = null;
function loadHls(): Promise<typeof HlsType> {
  if (!hlsModulePromise) hlsModulePromise = import('hls.js').then((m) => m.default);
  return hlsModulePromise;
}

export interface MseLoopHandlers {
  onFatal: (reason: StreamerFatalReason) => void;
  /** 周回が増えたとき（0 始まり） */
  onIteration?: (iteration: number) => void;
}

async function fetchBuffer(url: string, signal: AbortSignal): Promise<ArrayBuffer> {
  const res = await fetch(url, { signal });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.arrayBuffer();
}

/** MSE の区間ループを接続する。戻り値は cleanup（同期的に detach） */
function connectMseLoop(
  video: HTMLVideoElement,
  clip: VideoClip,
  handlersRef: { current: MseLoopHandlers | undefined },
  onAttached: () => void
): () => void {
  const abort = new AbortController();
  const url = (part: 'init' | number) =>
    api.getVideoClipFileUrl(clip.contentId, clip.fileName, part);
  void attachMseLoop({
    video,
    clip: { periodSec: clip.periodSec, parts: clip.parts, mime: clip.mime },
    fetchInit: (signal) => fetchBuffer(url('init'), signal),
    fetchPart: (i, signal) => fetchBuffer(url(i), signal),
    onFatal: (reason) => handlersRef.current?.onFatal(reason),
    onIteration: (k) => handlersRef.current?.onIteration?.(k),
    signal: abort.signal
  })
    .then(() => {
      if (!abort.signal.aborted) onAttached();
    })
    .catch(() => handlersRef.current?.onFatal('video-error'));
  return () => abort.abort();
}

/**
 * 責務: <video> 要素に再生ソース（直 MP4 / HLS / MSE の区間ループ）を接続し、ソース貼替の進行状況を返す。
 *       HLS は hls.js、ネイティブ HLS 対応(Safari/iOS)はそのまま video.src を使う。
 *       mode が 'mse-loop' のときは video.src を直接設定せず、utils/mseLoopStreamer（MediaSource /
 *       ManagedMediaSource へ区間の断片を繰り返し追記して継ぎ目なしでループ）に接続を任せる。
 * 利用元: VideoViewerBody / ファイル一覧モーダルの動画プレビュー（usePreviewVideoTransport）
 * 依存: hls.js（動的 import による遅延ロード。初期バンドルには含まれない）/
 *       utils/mseLoopStreamer（軽いので静的 import。MSE 経路は区間ループを張った時だけ動く）/
 *       api.getVideoClipFileUrl（断片の URL）
 * 注意: descriptor 変更で再接続。画質切替時は loadedmetadata で resumeAtRef の位置へ復帰する。
 *       reloading は「読込完了した descriptor」と現在の descriptor の差から算出（派生値）し、
 *       復帰完了(seeked/canplay)で現 descriptor を完了済みとして記録することで false になる。
 *       **video.src の持ち主はこの effect 1 つだけ**。MSE を別の effect で付け替えると、cleanup と
 *       mount の順序次第で `removeAttribute('src')+load()` が後から走って MSE が剥がれるため、
 *       mse-loop もこの effect の分岐として接続し、cleanup で同期的に detach する（AbortSignal で
 *       attach 完了前でも外せる）。detach の後に原本へ付け直すのは、descriptor が direct に戻って
 *       この effect が再実行されることで起きる。
 *       mse-loop のとき resumeAtRef は「media 時刻（0 始まり）」で、loadedmetadata ではなく
 *       attach の resolve 後（先読みが入った後）に seek する（0 なら seek しない）。
 *       mseHandlers（onFatal / onIteration）は ref 経由で最新を読み、effect の deps に入れない。
 */
export function useVideoPlayback(
  videoRef: RefObject<HTMLVideoElement | null>,
  descriptor: VideoPlaybackSource | null,
  resumeAtRef?: { current: number },
  mseHandlers?: MseLoopHandlers
): { reloading: boolean } {
  // 読込が完了した descriptor。現在の descriptor と異なれば貼替中(reloading)
  const [readyDescriptor, setReadyDescriptor] = useState<VideoPlaybackSource | null>(null);
  const handlersRef = useRef(mseHandlers);
  handlersRef.current = mseHandlers;

  useEffect(() => {
    const video = videoRef.current;
    if (!video || !descriptor) return;

    // 貼替前に保持しておいた再生位置へ戻し、戻し完了(seeked/canplay)で完了記録
    const target = resumeAtRef?.current ?? 0;
    const needSeek = target > 0;
    const restore = () => {
      if (needSeek) video.currentTime = target;
      if (resumeAtRef) resumeAtRef.current = 0;
      video.removeEventListener('loadedmetadata', restore);
    };
    // 復帰イベントを取りこぼしても無限スピナーにならないよう保険でタイムアウト解除
    const safety = window.setTimeout(() => setReadyDescriptor(descriptor), 12000);
    const done = () => {
      window.clearTimeout(safety);
      setReadyDescriptor(descriptor);
    };
    const onSeeked = () => needSeek && done();
    const onCanPlay = () => !needSeek && done();
    // MSE は loadedmetadata の時点では先読みが無いので、attach の resolve 後に seek する
    if (descriptor.mode !== 'mse-loop') video.addEventListener('loadedmetadata', restore);
    video.addEventListener('seeked', onSeeked);
    video.addEventListener('canplay', onCanPlay);
    const detachReload = () => {
      window.clearTimeout(safety);
      video.removeEventListener('loadedmetadata', restore);
      video.removeEventListener('seeked', onSeeked);
      video.removeEventListener('canplay', onCanPlay);
    };

    if (descriptor.mode === 'mse-loop') {
      const detach = connectMseLoop(video, descriptor.clip, handlersRef, () => {
        if (needSeek) video.currentTime = target;
        if (resumeAtRef) resumeAtRef.current = 0;
      });
      return () => {
        detachReload();
        detach();
      };
    }

    const nativeHls = video.canPlayType('application/vnd.apple.mpegurl') !== '';
    if (descriptor.mode === 'hls' && !nativeHls) {
      // hls.js を遅延ロードして接続。ロード完了前にクリーンアップされたら何もしない
      let disposed = false;
      let hls: HlsType | null = null;
      let usedSrcFallback = false;
      void loadHls().then((Hls) => {
        if (disposed) return;
        if (!Hls.isSupported()) {
          // hls.js 非対応環境では従来同様 video.src へフォールバック
          usedSrcFallback = true;
          video.src = descriptor.url;
          return;
        }
        const instance = new Hls();
        hls = instance;
        // シーク先セグメントのロード失敗やバッファ詰まりで停止し続けないよう復帰させる
        instance.on(Hls.Events.ERROR, (_evt, data) => {
          if (!data.fatal) return;
          if (data.type === Hls.ErrorTypes.NETWORK_ERROR) instance.startLoad();
          else if (data.type === Hls.ErrorTypes.MEDIA_ERROR) instance.recoverMediaError();
          else instance.destroy();
        });
        instance.loadSource(descriptor.url);
        instance.attachMedia(video);
      });
      return () => {
        disposed = true;
        detachReload();
        hls?.destroy();
        if (usedSrcFallback) {
          video.removeAttribute('src');
          video.load();
        }
      };
    }

    video.src = descriptor.url;
    return () => {
      detachReload();
      video.removeAttribute('src');
      video.load();
    };
  }, [videoRef, descriptor, resumeAtRef]);

  return { reloading: descriptor !== null && descriptor !== readyDescriptor };
}
