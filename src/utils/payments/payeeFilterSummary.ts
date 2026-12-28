// 取り込みのクリエイター一覧の「絞り込みの要約」。
// 状態の型は画面ごとに表示トグルの名前が違う（showImported / showRegistered）ので、
// トグルは `showAll: boolean` として個別の引数で受け、リセット系だけトグルのキー名を受け取る。

import type { PlatformOption } from './payeeFilter';

/** 「絞り込み」ボタンのバッジ。プラットフォーム指定 +1、トグル ON +1（検索語は数えない） */
export function activeFilterCount(platformId: number | null, showAll: boolean): number {
  return (platformId !== null ? 1 : 0) + (showAll ? 1 : 0);
}

/**
 * キャプションのチップ。プラットフォーム名（選択肢から引く。見つからなければ出さない）→
 * トグル ON のときだけ `showAllLabel`（「取り込み済みを含む」/「登録済みを含む」）
 */
export function filterChips(
  platformId: number | null,
  showAll: boolean,
  platforms: readonly PlatformOption[],
  showAllLabel: string
): string[] {
  const chips: string[] = [];
  const platform = platformId === null ? undefined : platforms.find((p) => p.id === platformId);
  if (platform) chips.push(platform.name);
  if (showAll) chips.push(showAllLabel);
  return chips;
}

type FilterBase = { platformId: number | null; q: string };

/** ドロワーの「リセット」。プラットフォームとトグルを既定へ戻し、検索語は残す */
export function resetFilters<K extends string, T extends FilterBase & Record<K, boolean>>(
  filters: T,
  showKey: K
): T {
  return { ...filters, platformId: null, [showKey]: false };
}
