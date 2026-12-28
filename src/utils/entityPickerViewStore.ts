/**
 * 責務: 人物選択モーダルの表示形式（カード / コンパクト行）の単一ストア。
 * useSyncExternalStore で配信する。端末ごとに localStorage で記憶する。
 * 一覧ページ用の peopleViewStore（キー ta:people:viewMode / 既定 'list'）とは
 * **別キー・別既定値**で完全に独立している（相乗りすると一覧側の既定を壊すため）。
 * getSnapshot はストレージを読まずキャッシュ値を返す（毎回の localStorage 読みは禁止）。
 * 前例: peopleViewStore.ts / contentsViewStore.ts
 */
import { safeGetItem, safeSetItem } from './safeLocalStorage';

export type EntityPickerViewMode = 'card' | 'compact';

// キーは EntityPicker へのリネーム後も **意図的に据え置く**。
// 変えると保存済みの表示形式が読めなくなり、全ユーザーの設定が既定へ戻るため。
// 名前を揃えたいなら移行処理（旧キーを読んで新キーへ書き直す）とセットで行うこと。
const STORAGE_KEY = 'ta:peoplePicker:viewMode';
const DEFAULT_VIEW_MODE: EntityPickerViewMode = 'card';

function isEntityPickerViewMode(value: string | null): value is EntityPickerViewMode {
  return value === 'card' || value === 'compact';
}

function load(): EntityPickerViewMode {
  const raw = safeGetItem(STORAGE_KEY);
  return isEntityPickerViewMode(raw) ? raw : DEFAULT_VIEW_MODE;
}

let listeners = new Set<() => void>();
let value: EntityPickerViewMode = load();

export function subscribeEntityPickerView(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** いま効いている表示形式。値が変わったときだけ参照が変わる（useSyncExternalStore のキャッシュ用） */
export function getEntityPickerViewMode(): EntityPickerViewMode {
  return value;
}

/** 表示形式を更新し、即座に localStorage へ保存する。値が変わらない場合は何もしない */
export function setEntityPickerViewMode(next: EntityPickerViewMode): void {
  if (next === value) return;
  value = next;
  safeSetItem(STORAGE_KEY, next);
  for (const l of listeners) l();
}

/** テスト専用: モジュールキャッシュを localStorage の内容から再構築する */
export function resetEntityPickerViewStoreForTest(): void {
  listeners = new Set();
  value = load();
}
