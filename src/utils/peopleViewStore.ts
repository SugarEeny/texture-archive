/**
 * 責務: クリエイター / パブリッシャー一覧の表示形式（カード / リスト）の単一ストア。現在の購読元はタグ一覧（TagsPage）だけ
 * （クリエイター / パブリッシャー / シリーズ一覧はギャラリーカード固定）。型 PeopleViewMode は EntityPickerHeader も使う。
 * useSyncExternalStore で配信する。共通の1キーを使う。
 * getSnapshot はストレージを読まずキャッシュ値を返す（毎回の localStorage 読みは禁止）。
 * 前例: contentsViewStore.ts
 */
import { safeGetItem, safeSetItem } from './safeLocalStorage';

export type PeopleViewMode = 'card' | 'list';

const STORAGE_KEY = 'ta:people:viewMode';
const DEFAULT_VIEW_MODE: PeopleViewMode = 'list';

function isPeopleViewMode(value: string | null): value is PeopleViewMode {
  return value === 'card' || value === 'list';
}

function load(): PeopleViewMode {
  const raw = safeGetItem(STORAGE_KEY);
  return isPeopleViewMode(raw) ? raw : DEFAULT_VIEW_MODE;
}

let listeners = new Set<() => void>();
let value: PeopleViewMode = load();

export function subscribePeopleView(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** いま効いている表示形式。値が変わったときだけ参照が変わる（useSyncExternalStore のキャッシュ用） */
export function getPeopleViewMode(): PeopleViewMode {
  return value;
}

/** 表示形式を更新し、即座に localStorage へ保存する。値が変わらない場合は何もしない */
export function setPeopleViewMode(next: PeopleViewMode): void {
  if (next === value) return;
  value = next;
  safeSetItem(STORAGE_KEY, next);
  for (const l of listeners) l();
}

/** テスト専用: モジュールキャッシュを localStorage の内容から再構築する */
export function resetPeopleViewStoreForTest(): void {
  listeners = new Set();
  value = load();
}
