/**
 * 責務: ホームの表示先（UserSetting の `home`）の単一ストア。useSyncExternalStore で配信し、取得は dedup する
 * 利用元: HomeRedirect（`/` の行き先解決）/ HomeTargetField（設定画面の選択）
 * 依存: api.getHomeSetting / api.putHomeSetting / logger
 * 注意: `/` の解決と設定画面は別ツリーで props を渡せないためモジュールストアにしている
 *       （customViewsStore / dashboardsStore と同型）。取得は in-flight Promise を共有し、
 *       reject した Promise は残さない（次回参照で取り直す）。保存は楽観更新（先に反映 → PUT →
 *       失敗したら巻き戻す）。getSnapshot は値のキャッシュを返すだけで通信しない（null = 未取得）。
 */
import { useEffect, useSyncExternalStore } from 'react';
import { api } from '../services/api';
import { logger } from './logger';
import type { HomeSetting } from '../types/homeSetting';

let listeners = new Set<() => void>();
let value: HomeSetting | null = null;
let inflight: Promise<void> | null = null;
let loadFailed = false;

function emit(): void {
  for (const l of listeners) l();
}

export function subscribeHomeSetting(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** いま保持している設定。null は「まだ取得していない」 */
export function getHomeSettingSnapshot(): HomeSetting | null {
  return value;
}

/**
 * 直近の取得が失敗したままか。**「まだ取得していない（null）」と区別するために要る** —
 * `/` の行き先解決は値が揃うまで待つので、これが無いと通信が落ちた時に入口が
 * 永久スピナーになる（失敗しても value は null のままで、再取得も走らない）。
 */
export function getHomeSettingLoadFailed(): boolean {
  return loadFailed;
}

/** 設定を取得する。取得済み or 進行中なら通信しない */
export function ensureHomeSettingLoaded(): Promise<void> {
  if (value !== null) return Promise.resolve();
  if (inflight) return inflight;
  loadFailed = false;
  const p = api
    .getHomeSetting()
    .then((setting) => {
      value = setting;
      emit();
    })
    .catch((e) => {
      // value は null のままにする（次回参照でもう一度取りに行かせる）。
      // ただし失敗したことは通知する — 待っている側が待ち続けないようにするため。
      // value が変わらないので useHomeSetting の再取得 effect は再実行されない（ループしない）
      loadFailed = true;
      logger.error('homeSettingStore', 'ホームの表示先の取得に失敗しました', e);
      emit();
    })
    .finally(() => {
      if (inflight === p) inflight = null;
    });
  inflight = p;
  return p;
}

/**
 * 設定を購読する。null は未取得。
 * 未取得なら取得を促すので、呼び出し側で ensureHomeSettingLoaded を呼ぶ必要はない。
 */
export function useHomeSetting(): HomeSetting | null {
  const setting = useSyncExternalStore(subscribeHomeSetting, getHomeSettingSnapshot);

  useEffect(() => {
    if (setting === null) void ensureHomeSettingLoaded();
  }, [setting]);

  return setting;
}

/**
 * 直近の取得が失敗したままかを購読する。**待たせる側だけが使う**
 * （取得できなかったときに何を出すかは呼び出し側の判断）。
 */
export function useHomeSettingLoadFailed(): boolean {
  return useSyncExternalStore(subscribeHomeSetting, getHomeSettingLoadFailed);
}

/** 設定を保存する。先に画面へ反映し、失敗したら元へ戻す。成功したら true */
export async function saveHomeSetting(next: HomeSetting): Promise<boolean> {
  const previous = value;
  value = next;
  emit();
  try {
    await api.putHomeSetting(next);
    return true;
  } catch (e) {
    logger.error('homeSettingStore', 'ホームの表示先の保存に失敗しました', e);
    value = previous;
    emit();
    return false;
  }
}

/**
 * 読み込み済みの値を捨てて次回参照時に取り直させる。
 * アカウントに紐づく設定なので、ユーザー切替時（login / logout）に必ず呼ぶ（userScopedCaches 経由）。
 */
export function invalidateHomeSetting(): void {
  value = null;
  inflight = null;
  loadFailed = false;
  emit();
}

/** テスト専用: モジュールレベルの状態を初期化する */
export function resetHomeSettingForTest(): void {
  listeners = new Set();
  value = null;
  inflight = null;
  loadFailed = false;
}
