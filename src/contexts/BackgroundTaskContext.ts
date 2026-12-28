// Context 定義と hook のみ（Provider は BackgroundTaskProvider.tsx。react-refresh 対応で分離）
import { createContext, useContext } from 'react';
import type { TaskSnapshot } from '../types/backgroundTasks';

export interface BackgroundTaskContextValue {
  /** 走行中・終了済みのタスク。終了済みは人が破棄するまで残る */
  tasks: TaskSnapshot[];
  /** タスクを開始した直後に呼ぶ。ポーリングが始まる */
  refresh: () => void;
  cancel: (id: string) => Promise<void>;
  dismiss: (id: string) => Promise<void>;
}

export const BackgroundTaskContext = createContext<BackgroundTaskContextValue | null>(null);

/**
 * **タスクの中身を読む側だけが使う。** 走行中は数秒おきに値が変わるので、
 * 購読したコンポーネントはその周期で再レンダリングされる。
 * 「タスクがあるか」だけが要るなら `useBackgroundTaskPresence` を使うこと。
 */
export function useBackgroundTasks(): BackgroundTaskContextValue {
  const ctx = useContext(BackgroundTaskContext);
  if (!ctx) throw new Error('useBackgroundTasks must be used inside BackgroundTaskProvider');
  return ctx;
}

/**
 * 「バックグラウンドタスクが 1 件でもあるか」だけを配る低頻度の Context。
 *
 * 進捗そのものと分けてあるのは、アプリシェル（ヘッダー・サイドバー）が
 * タスク配列を購読すると**走査中ずっと数秒おきに全体が再レンダリングされる**ため。
 * 値が真偽値なので、有無が反転したときしか消費側は動かない
 * （前例: PersistentAudioContext の Queue/Player 分割）。
 */
export const BackgroundTaskPresenceContext = createContext(false);

export function useBackgroundTaskPresence(): boolean {
  return useContext(BackgroundTaskPresenceContext);
}
