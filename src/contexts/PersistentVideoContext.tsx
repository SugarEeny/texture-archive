/**
 * 責務: 永続 <video> セッションの Context 定義と consumer hook。
 *       Provider 本体（<video> 生成・セッション駆動）は PersistentVideoProvider.tsx
 *       （react-refresh 対応でコンポーネントと定義を分離）。
 *       Context は 2 分割: セッション/PiP 等（低頻度更新）とプレイヤー状態
 *       （timeupdate による高頻度更新 ≒ 秒間 4 回）を分けることで、
 *       レイアウト層（AppLayout / AppHeaderCenter）等のセッション消費側が
 *       PiP 再生中も再レンダーされないようにする（音声側の
 *       AudioQueueContext / AudioPlayerContext 分割と同じ構造）。
 * 利用元: useVideoViewerOrchestrator（結合版 usePersistentVideo を消費）/
 *         useMiniPlayerState（両 Context を nullable 消費）/
 *         PersistentAudioProvider（useVideoSession で排他制御）/
 *         PersistentVideoProvider（供給）
 */
import { createContext, useContext, useMemo } from 'react';
import type { RefObject } from 'react';
import type { VideoController } from '../hooks/viewer/useVideoController';
import type { VideoPictureInPicture } from '../hooks/useVideoPictureInPicture';
import type { VideoClip, VideoPlaybackDescriptor, VideoQuality } from '../types/video';

export interface VideoSession {
  contentId: number;
  title: string;
  thumbnailUrl: string | null;
  fileCount: number;
  fileIndex: number;
  quality: VideoQuality;
  version?: string;
  startAtMs?: number;
  skipResume: boolean;
  /**
   * 選択中の音声トラック（音声ストリーム内の 0 始まり相対 index）。
   * null / 未指定 = サーバの既定トラック。
   * **再生中のみ有効で保存しない**（要件）: openSession は params をそのまま
   * session にするだけで前セッションの audioTrack を引き継がないため、
   * 作品切替・ファイル切替・開き直しのたびに自動的に既定トラックへ戻る。
   */
  audioTrack?: number | null;
  /**
   * 再生キューが開いたセッションか。
   *
   * **音声との排他をこれで切り替える**。従来は「動画セッションがある＝音声を止める /
   * 音声が鳴った＝動画セッションを閉じる」の双方向で殺し合っていたが、1本のキューが
   * audio→video→audio と前進すると、次の音声が鳴った瞬間に自分で開いた動画セッションを
   * 閉じてしまう。キューが駆動している間は「装置の所有権を移す」（相手の要素を止めるだけで
   * セッションは畳まない）形にする。
   */
  queueDriven?: boolean;
  /**
   * ビューアー外で映像を出さずに鳴らし続けている単発のセッションか。
   * 離脱時の挙動が 'audio' のとき useVideoSessionLifetime が付ける（キュー駆動には付けない）。
   * ビューアーへ戻って openSession し直すと params に無いため自然に外れる。
   */
  audioOnly?: boolean;
}

/** 低頻度更新側: セッションのライフサイクル・descriptor・PiP */
export interface VideoSessionContextValue {
  /**
   * 永続 <video> 要素。ref は参照が安定しているため低頻度側に置いても再レンダーを増やさない。
   * MediaSessionBridge が高頻度側（VideoPlayerContext）を購読せずに要素を操作するために必要。
   */
  videoRef: RefObject<HTMLVideoElement | null>;
  session: VideoSession | null;
  descriptor: VideoPlaybackDescriptor | null;
  error: string | null;
  reloading: boolean;
  /**
   * セッションを開く。`opts.autoplay` の既定は true（ビューアーで開く＝見る意思がある）。
   * **復元でキューが開くときだけ false**にする（保存された列を読み直しただけで鳴らさない）。
   */
  openSession: (params: VideoSession, opts?: { autoplay?: boolean }) => void;
  closeSession: () => void;
  /**
   * セッションに「音声のみ」の印を付ける。付けてからビューアーを出ると、離脱時の挙動の設定に
   * 関係なく閉じずに音だけで続く（ビューアーの「バックグラウンド再生」ボタン）
   */
  continueAsAudioOnly: () => void;
  changeQuality: (q: VideoQuality) => void;
  changeAudioTrack: (audioTrack: number | null) => void;
  mountInto: (el: HTMLElement) => void;
  returnHome: () => void;
  pip: VideoPictureInPicture;
  /** MSE の継ぎ目なしループ中の区間（A-B 区間リピート用）。ループ中でなければ null */
  activeLoop: VideoClip | null;
  /** ループへ入る。srcSec は原本の時刻（通常 A）。貼替後は A の頭から始まる */
  enterLoop: (clip: VideoClip, srcSec: number) => void;
  /** 原本の時刻 srcSec へ戻ってループを抜ける。ループ中でなければ何もしない */
  exitLoopTo: (srcSec: number) => void;
  /** MSE を諦めた区間のキー（useVideoLoopSource の loopKey）。区間ごとに MSE を再試行しないために使う */
  abandonedLoops: ReadonlySet<string>;
}

/** 高頻度更新側: timeupdate ごとに更新される controller 状態 */
export interface VideoPlayerContextValue {
  videoRef: RefObject<HTMLVideoElement | null>;
  c: VideoController;
  /**
   * MSE ループの周回数（0 始まり。ループに入るたび 0）。周回ごとにしか変わらないが、
   * 消費するのはビューアーだけなので、レイアウト層が購読する低頻度側へは置かない
   */
  loopIteration: number;
}

/** 結合型（既存消費側・テストの mock 互換のため維持） */
export type PersistentVideoContextValue = VideoSessionContextValue & VideoPlayerContextValue;

export const VideoSessionContext = createContext<VideoSessionContextValue | null>(null);
export const VideoPlayerContext = createContext<VideoPlayerContextValue | null>(null);

export function useVideoSession(): VideoSessionContextValue {
  const ctx = useContext(VideoSessionContext);
  if (!ctx) throw new Error('useVideoSession must be used within PersistentVideoProvider');
  return ctx;
}

export function useVideoPlayer(): VideoPlayerContextValue {
  const ctx = useContext(VideoPlayerContext);
  if (!ctx) throw new Error('useVideoPlayer must be used within PersistentVideoProvider');
  return ctx;
}

/**
 * 結合版 consumer。ビューアー本体（useVideoViewerOrchestrator / VideoViewerBody）のように
 * 高頻度更新を含む全状態が必要な消費側向け。レイアウト層では使わないこと
 * （低頻度側だけで足りるなら useVideoSession を使う）。
 */
export function usePersistentVideo(): PersistentVideoContextValue {
  const session = useContext(VideoSessionContext);
  const player = useContext(VideoPlayerContext);
  const merged = useMemo(
    () => (session && player ? { ...session, ...player } : null),
    [session, player]
  );
  if (!merged) throw new Error('usePersistentVideo must be used within PersistentVideoProvider');
  return merged;
}
