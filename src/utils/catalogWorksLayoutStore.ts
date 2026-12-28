/**
 * 責務: カタログ詳細（クリエイター / パブリッシャー / シリーズ / タグ）の作品一覧の表示形式（カード / ギャラリー）の単一ストア。
 * 4 画面で 1 キーを共有し、/contents の viewMode とは独立。useSyncExternalStore で配信する。
 * getSnapshot はストレージを読まずキャッシュ値を返す（毎回の localStorage 読みは禁止）。
 * 前例: peopleViewStore.ts
 */
import { safeGetItem, safeSetItem } from './safeLocalStorage';

export type CatalogWorksLayout = 'card' | 'gallery';

const STORAGE_KEY = 'ta:catalog:worksLayout';
const DEFAULT_LAYOUT: CatalogWorksLayout = 'card';

function isCatalogWorksLayout(value: string | null): value is CatalogWorksLayout {
  return value === 'card' || value === 'gallery';
}

function load(): CatalogWorksLayout {
  const raw = safeGetItem(STORAGE_KEY);
  return isCatalogWorksLayout(raw) ? raw : DEFAULT_LAYOUT;
}

let listeners = new Set<() => void>();
let value: CatalogWorksLayout = load();

export function subscribeCatalogWorksLayout(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** いま効いている表示形式。値が変わったときだけ参照が変わる（useSyncExternalStore のキャッシュ用） */
export function getCatalogWorksLayout(): CatalogWorksLayout {
  return value;
}

/** 表示形式を更新し、即座に localStorage へ保存する。値が変わらない場合は何もしない */
export function setCatalogWorksLayout(next: CatalogWorksLayout): void {
  if (next === value) return;
  value = next;
  safeSetItem(STORAGE_KEY, next);
  for (const l of listeners) l();
}

/** テスト専用: モジュールキャッシュを localStorage の内容から再構築する */
export function resetCatalogWorksLayoutStoreForTest(): void {
  listeners = new Set();
  value = load();
}
