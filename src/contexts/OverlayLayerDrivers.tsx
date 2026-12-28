/**
 * 責務: 重ねて再生の層の永続メディア要素を作る・解放するドライバ（今回は音声のみ）。
 * 利用元: OverlayPlaybackProvider
 * 注意: 要素は DOM に挿さずに鳴らす（PersistentAudioProvider と同じ形）。
 *       自動再生は play() ではなく autoplay → src の順で表現する（docs/lessons.md）。
 *       クリックの処理の中で同期的に呼ばれる前提。
 */
import { buildAudioFileUrl } from '../utils/audioQueue';
import type { OverlayLayer } from '../utils/overlayLayers';

/** 音声の層（動画の音だけを含む）の要素を作り、autoplay → src の順で貼って鳴らし始める */
export function createAudioLayerElement(layer: OverlayLayer): HTMLAudioElement {
  const el = document.createElement('audio');
  el.preload = 'auto';
  el.loop = layer.loop;
  el.volume = 1;
  el.muted = false;
  el.autoplay = true;
  // 音だけの動画は動画の直配信の口を使う（/audio/file は mp4 を octet-stream で返し Safari が嫌う）
  el.src = layer.audioOnly
    ? `/api/contents/${layer.contentId}/video/file?fileIndex=${layer.fileIndex}`
    : buildAudioFileUrl(layer.contentId, layer.fileIndex);
  return el;
}

/** 要素を止めてソースを手放す（jsdom には load が無いので存在確認する） */
export function releaseMediaElement(el: HTMLMediaElement): void {
  if (typeof el.pause === 'function') {
    try {
      el.pause();
    } catch {
      // jsdom 等の未実装は無視
    }
  }
  el.removeAttribute('src');
  el.remove();
  if (typeof el.load === 'function') {
    try {
      el.load();
    } catch {
      // 未実装環境は無視
    }
  }
}

/**
 * 動画の層の要素を作って home host へ挿し、その場で load() してクリックの許可を取る。
 * src は貼らない（descriptor 取得後に useVideoPlayback が autoplay → src の順で貼る）。
 */
export function createVideoLayerElement(
  layer: OverlayLayer,
  home: HTMLElement | null
): HTMLVideoElement {
  const el = document.createElement('video');
  el.playsInline = true;
  el.preload = 'auto';
  el.loop = layer.loop;
  el.volume = 1;
  el.muted = false;
  el.autoplay = true;
  el.className = 'absolute inset-0 h-full w-full object-contain';
  home?.appendChild(el);
  if (typeof el.load === 'function') {
    try {
      el.load();
    } catch {
      // 未実装環境は無視
    }
  }
  return el;
}
