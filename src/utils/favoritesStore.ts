/**
 * 責務: クリエイター / パブリッシャー / シリーズのお気に入り集合の単一ストア。useSyncExternalStore で配信し、取得は dedup する
 * 利用元: useFavorites（一覧の星・絞り込み・ソート、詳細ページの星）
 * 依存: api.getFavorites / api.setFavorite / logger
 * 注意: 一覧ページと詳細ページ、カードと絞り込みトグルは props を渡せない関係なのでモジュールストアにしている。
 *       overview / profile のレスポンスには isFavorite を載せていない（載せると楽観値と古いサーバー値が
 *       並存し、解消のための再取得で VirtuosoGrid のスクロール位置が飛ぶ）。このストアが唯一の真実源。
 *       保存は楽観更新（先に画面へ反映 → PUT/DELETE → 失敗したら巻き戻す）。
 *       getSnapshot は値のキャッシュを返すだけで通信しない（null = 未取得、空 Map = お気に入り0件）。
 *       state と該当 kind の Map は毎回作り直す（in-place mutate すると同一参照で再レンダーされない）。
 */
import { api } from '../services/api';
import { logger } from './logger';
import type { FavoriteKind, FavoritesResponse } from '../services/api';

/** id → お気に入り登録時刻（epoch ms）。Set ではなく Map なのは「お気に入り順」ソートに時刻が要るため */
export type FavoritesState = Readonly<Record<FavoriteKind, ReadonlyMap<number, number>>>;

const KINDS: readonly FavoriteKind[] = ['creator', 'publisher', 'series'];

let listeners = new Set<() => void>();
let value: FavoritesState | null = null;
let inflight: Promise<void> | null = null;

function emit(): void {
  for (const l of listeners) l();
}

function toState(response: FavoritesResponse): FavoritesState {
  const entries = KINDS.map((kind) => [
    kind,
    new Map((response[kind] ?? []).map((f) => [f.id, Date.parse(f.favoritedAt)]))
  ]);
  return Object.fromEntries(entries) as FavoritesState;
}

export function subscribeFavorites(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** いま保持しているお気に入り集合。null は「まだ取得していない」（0件と区別する） */
export function getFavorites(): FavoritesState | null {
  return value;
}

/** お気に入りを取得する。取得済み or 進行中なら通信しない */
export function ensureFavoritesLoaded(): Promise<void> {
  if (value !== null) return Promise.resolve();
  if (inflight) return inflight;
  const p = api
    .getFavorites()
    .then((response) => {
      value = toState(response);
      emit();
    })
    .catch((e) => {
      logger.error('favoritesStore', 'お気に入りの取得に失敗しました', e);
    })
    .finally(() => {
      if (inflight === p) inflight = null;
    });
  inflight = p;
  return p;
}

/** 対象 kind の Map だけを差し替えた新しい state を作る（他 kind は参照を維持する） */
function withKind(
  base: FavoritesState,
  kind: FavoriteKind,
  next: ReadonlyMap<number, number>
): FavoritesState {
  return { ...base, [kind]: next };
}

async function applyToggle(kind: FavoriteKind, id: number, next: boolean): Promise<boolean> {
  const previous = value;
  if (!previous) return false;

  const nextMap = new Map(previous[kind]);
  if (next) nextMap.set(id, Date.now());
  else nextMap.delete(id);
  value = withKind(previous, kind, nextMap);
  emit();

  try {
    await api.setFavorite(kind, id, next);
    return true;
  } catch (e) {
    logger.error('favoritesStore', 'お気に入りの更新に失敗しました', e);
    value = previous;
    emit();
    return false;
  }
}

/**
 * お気に入りを登録 / 解除する。先に画面へ反映し、失敗したら元へ戻す。成功したら true。
 *
 * 取得済みなら**同期的に**画面へ反映する（await を挟むと星の反応が1マイクロタスク遅れる）。
 * 未取得のときだけ先に取得する（星を出すのは取得後なので通常は起きない経路）。
 */
export function toggleFavorite(kind: FavoriteKind, id: number, next: boolean): Promise<boolean> {
  if (value === null) {
    return ensureFavoritesLoaded().then(() => applyToggle(kind, id, next));
  }
  return applyToggle(kind, id, next);
}

/**
 * 読み込み済みのお気に入りを捨てて次回参照時に取り直させる。
 * ユーザー個人のデータなのでユーザー切替時（login / logout）に必ず呼ぶ（userScopedCaches 経由）。
 */
export function invalidateFavorites(): void {
  value = null;
  inflight = null;
  emit();
}

/** テスト専用: モジュールレベルの状態を初期化する */
export function resetFavoritesStoreForTest(): void {
  listeners = new Set();
  value = null;
  inflight = null;
}
