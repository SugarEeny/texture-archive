/**
 * 責務: 作品一覧のカスタムビュー一覧の単一ストア。useSyncExternalStore で配信し、取得は dedup する
 * 利用元: useCustomViews（サイドバーの一覧・ドロワーのフッター）
 * 依存: api.getCustomViews / api.updateCustomViews / logger
 * 注意: サイドバーとドロワーは兄弟で props を渡せないためモジュールストアにしている。
 *       取得は in-flight Promise を共有し、reject した Promise は残さない（viewerSettingsCache と同型）。
 *       保存は楽観更新（先に画面へ反映 → PUT → 失敗したら巻き戻す）。UI 側でスピナーを出さずに済む代わり、
 *       失敗時は元の配列へ戻るのでユーザーには「保存されなかった」ことが見た目で伝わる。
 *       getSnapshot は値のキャッシュを返すだけで通信しない（null = 未取得、[] = ビューが0件）。
 */
import { api } from '../services/api';
import { logger } from './logger';
import type { CustomView } from '../types/customView';

let listeners = new Set<() => void>();
let value: CustomView[] | null = null;
let inflight: Promise<void> | null = null;

function emit(): void {
  for (const l of listeners) l();
}

export function subscribeCustomViews(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** いま保持しているビュー一覧。null は「まだ取得していない」（0件と区別する） */
export function getCustomViews(): CustomView[] | null {
  return value;
}

/** ビュー一覧を取得する。取得済み or 進行中なら通信しない */
export function ensureCustomViewsLoaded(): Promise<void> {
  if (value !== null) return Promise.resolve();
  if (inflight) return inflight;
  const p = api
    .getCustomViews()
    .then((views) => {
      value = views;
      emit();
    })
    .catch((e) => {
      logger.error('customViewsStore', 'カスタムビューの取得に失敗しました', e);
    })
    .finally(() => {
      if (inflight === p) inflight = null;
    });
  inflight = p;
  return p;
}

/** ビュー一覧を保存する。先に画面へ反映し、失敗したら元へ戻す。成功したら true */
export async function saveCustomViews(next: CustomView[]): Promise<boolean> {
  const previous = value;
  value = next;
  emit();
  try {
    await api.updateCustomViews(next);
    return true;
  } catch (e) {
    logger.error('customViewsStore', 'カスタムビューの保存に失敗しました', e);
    value = previous;
    emit();
    return false;
  }
}

/**
 * 読み込み済みのビューを捨てて次回参照時に取り直させる。
 * カスタムビューは v15 でユーザー個人の設定になったため、ユーザー切替時
 * （login / logout）にも呼ぶ必要がある（userScopedCaches 経由）。
 * 購読者には通知して再取得させる。
 */
export function invalidateCustomViews(): void {
  value = null;
  inflight = null;
  for (const l of listeners) l();
}

/** テスト専用: モジュールレベルの状態を初期化する */
export function resetCustomViewsForTest(): void {
  listeners = new Set();
  value = null;
  inflight = null;
}
