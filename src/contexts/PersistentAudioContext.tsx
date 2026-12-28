/**
 * 責務: 永続 <audio> と再生キューの Context 定義と consumer hook。
 *       Provider 本体（<audio> 生成・キュー駆動）は PersistentAudioProvider.tsx
 *       （react-refresh 対応でコンポーネントと定義を分離）。
 *       Context は 2 分割: キュー操作（低頻度更新）とプレイヤー状態（timeupdate 高頻度更新）を
 *       分けることで、カードメニュー等のキュー消費側が再生中も再レンダーされないようにする。
 * 利用元: useAudioViewerOrchestrator / カードメニュー / 詳細ページ（消費）/ PersistentAudioProvider（供給）
 */
import { createContext, useContext } from 'react';
import type { RefObject } from 'react';
import type { VideoController } from '../hooks/viewer/useVideoController';
import type { AudioQueueItem, PlayQueueKind } from '../utils/audioQueue';

/** リピートモード（なし / 1曲 / キュー全体） */
export type RepeatMode = 'none' | 'one' | 'all';

export interface PlayContentOptions {
  /** 開始トラック（既定 0） */
  fileIndex?: number;
  /** 明示開始位置 ms（?t= クエリ。サーバ再開より優先） */
  startAtMs?: number;
  /** 先頭から再生（サーバ進捗の自動再開をスキップ） */
  restart?: boolean;
  /**
   * プログレスバー長押し等、ユーザーが今まさに指定した位置であることを示す。
   * true の時のみ、再生中の同一トラックへの playContent が startAtMs を反映する
   * （通常はキャッシュされた古い位置への巻き戻り防止のため無視される）。
   * サーバキャッシュ／最後に読んだ位置由来の呼び出しでは true にしないこと。
   */
  seek?: boolean;
}

export interface AudioQueueContextValue {
  /**
   * 永続 <audio> 要素。ref は参照が安定しているため低頻度側に置いても再レンダーを増やさない。
   * MediaSessionBridge が高頻度側（AudioPlayerContext）を購読せずに要素を操作するために必要。
   */
  audioRef: RefObject<HTMLAudioElement | null>;
  queue: AudioQueueItem[];
  /** 空キューは -1 */
  currentIndex: number;
  currentItem: AudioQueueItem | null;
  /**
   * 今どちらの装置が鳴っている（べき）か。`currentItem.kind` から導出する。
   *
   * **真実はこれ1つ**。MediaSession の書き手もミニプレイヤーの表示種別もここを読む —
   * 「動画セッションがあるか」と「キューの現在項目」の2つを別々に見ると、
   * キューが装置をまたいで前進する瞬間に食い違う。
   */
  currentDevice: PlayQueueKind | null;
  /** キューを置換して再生開始。同一 contentId が既にキューにあれば置換せずジャンプ */
  playContent: (items: AudioQueueItem[], opts?: PlayContentOptions) => void;
  /**
   * キューを置き換えて **startIndex の位置から**再生する（プレイリスト / 一覧の通し再生）。
   * playContent と違い先頭作品で照合しないので、複数作品の列で狙った行から鳴る。
   * 開始は常に先頭から（進捗による再開は playContent 限定）。
   */
  playQueue: (items: AudioQueueItem[], startIndex?: number) => void;
  /** 末尾に追加（重複スキップ）。再生は開始しない */
  enqueueContent: (items: AudioQueueItem[]) => void;
  playAt: (index: number) => void;
  next: () => void;
  prev: () => void;
  removeAt: (index: number) => void;
  reorder: (from: number, to: number) => void;
  /** 再生中は現在トラックだけ残し、停止中は全消去する */
  clearQueue: () => void;
  repeatMode: RepeatMode;
  /** none → all → one → none の順で切り替える */
  cycleRepeatMode: () => void;
  /** モードを直接指定する（設定画面用）。即座に反映・永続化される */
  setRepeatMode: (mode: RepeatMode) => void;
}

export interface AudioPlayerContextValue {
  audioRef: RefObject<HTMLAudioElement | null>;
  c: VideoController;
  /** 現在トラックのデコード不能エラー等（全トラック失敗で停止した時のみ残る） */
  trackError: string | null;
}

export const AudioQueueContext = createContext<AudioQueueContextValue | null>(null);
export const AudioPlayerContext = createContext<AudioPlayerContextValue | null>(null);

export function useAudioQueue(): AudioQueueContextValue {
  const ctx = useContext(AudioQueueContext);
  if (!ctx) throw new Error('useAudioQueue must be used within PersistentAudioProvider');
  return ctx;
}

export function useAudioPlayer(): AudioPlayerContextValue {
  const ctx = useContext(AudioPlayerContext);
  if (!ctx) throw new Error('useAudioPlayer must be used within PersistentAudioProvider');
  return ctx;
}
