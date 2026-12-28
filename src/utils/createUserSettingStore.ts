/**
 * 責務: ユーザー個人設定 1 件分の単一ストアを作る（useSyncExternalStore で配信・取得は dedup）
 * 利用元: newBadgeSettingStore（home は従来の homeSettingStore のまま）
 * 依存: logger
 * 注意: getSnapshot は値のキャッシュを返すだけで通信しない（null = 未取得）。reject した Promise は
 *       残さず次回参照で取り直す。保存は楽観更新（先に反映 → PUT → 失敗したら巻き戻す）。
 *       API 呼び出しは同期例外も catch で拾うため Promise.resolve().then で包む。
 *       アカウントに紐づくので、作ったストアの invalidate は userScopedCaches へ登録すること。
 */
import { useEffect, useSyncExternalStore } from 'react';
import { logger } from './logger';

export interface UserSettingStore<T> {
  subscribe: (listener: () => void) => () => void;
  /** いま保持している値。null は未取得 */
  getSnapshot: () => T | null;
  /** 直近の取得が失敗したままか（「未取得」と区別するため） */
  getLoadFailed: () => boolean;
  ensureLoaded: () => Promise<void>;
  /** 購読する。未取得なら取得を始める（AppLayout・設定欄用） */
  useValue: () => T | null;
  /** 購読するだけ。取得は始めない（カードの葉部品用） */
  useValueReadOnly: () => T | null;
  useLoadFailed: () => boolean;
  /** 先に反映し、失敗したら戻す。成功したら true */
  save: (next: T) => Promise<boolean>;
  invalidate: () => void;
  reset: () => void;
}

export function createUserSettingStore<T>(
  get: () => Promise<T>,
  put: (value: T) => Promise<unknown>,
  name: string
): UserSettingStore<T> {
  let listeners = new Set<() => void>();
  let value: T | null = null;
  let inflight: Promise<void> | null = null;
  let loadFailed = false;

  const emit = (): void => {
    for (const l of listeners) l();
  };
  const subscribe = (listener: () => void): (() => void) => {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  };
  const getSnapshot = (): T | null => value;
  const getLoadFailed = (): boolean => loadFailed;

  const ensureLoaded = (): Promise<void> => {
    if (value !== null) return Promise.resolve();
    if (inflight) return inflight;
    loadFailed = false;
    const p = Promise.resolve()
      .then(() => get())
      .then((v) => {
        value = v;
        emit();
      })
      .catch((e) => {
        // value は null のまま。失敗は通知する（待つ側が待ち続けないように）
        loadFailed = true;
        logger.error(name, '設定の取得に失敗しました', e);
        emit();
      })
      .finally(() => {
        if (inflight === p) inflight = null;
      });
    inflight = p;
    return p;
  };

  const useValueReadOnly = (): T | null => useSyncExternalStore(subscribe, getSnapshot);

  const useValue = (): T | null => {
    const v = useValueReadOnly();
    useEffect(() => {
      if (v === null) void ensureLoaded();
    }, [v]);
    return v;
  };

  const useLoadFailed = (): boolean => useSyncExternalStore(subscribe, getLoadFailed);

  const save = async (next: T): Promise<boolean> => {
    const previous = value;
    value = next;
    emit();
    try {
      await Promise.resolve().then(() => put(next));
      return true;
    } catch (e) {
      logger.error(name, '設定の保存に失敗しました', e);
      value = previous;
      emit();
      return false;
    }
  };

  const invalidate = (): void => {
    value = null;
    inflight = null;
    loadFailed = false;
    emit();
  };

  const reset = (): void => {
    listeners = new Set();
    value = null;
    inflight = null;
    loadFailed = false;
  };

  return {
    subscribe,
    getSnapshot,
    getLoadFailed,
    ensureLoaded,
    useValue,
    useValueReadOnly,
    useLoadFailed,
    save,
    invalidate,
    reset
  };
}
