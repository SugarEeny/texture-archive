import { EMPTY_COLLECTED_FILTERS } from '../../hooks/inbox/useCollectedList';
import type { CollectedListFilters, CollectedStatus } from '../../hooks/inbox/useCollectedList';
import type { CollectedSort } from '../../services/api/inboxApi';

const STATUS_LABELS: Record<CollectedStatus, string> = {
  all: 'すべて',
  unlinked: '未紐付け',
  linked: '紐付け済み',
  broken: '壊れている'
};

const SORT_LABELS: Record<CollectedSort, string> = {
  collected_desc: '採録が新しい順',
  collected_asc: '採録が古い順',
  title_asc: '題名順'
};

const SORT_SHORT_LABELS: Record<CollectedSort, string> = {
  collected_desc: '新しい順',
  collected_asc: '古い順',
  title_asc: '題名順'
};

/** 状態の表示名（ドロワーの選択肢・キャプションのチップ） */
export function statusLabel(status: CollectedStatus): string {
  return STATUS_LABELS[status];
}

/** 並び順の長い名前（ドロワーの選択肢） */
export function sortLabel(sort: CollectedSort): string {
  return SORT_LABELS[sort];
}

/** 並び順の短い名前（キャプション右端） */
export function sortShortLabel(sort: CollectedSort): string {
  return SORT_SHORT_LABELS[sort];
}

/** キャプションのチップ。状態は 'all' 以外なら既定の「未紐付け」も出す。q と sort は出さない */
export function filterChips(filters: CollectedListFilters): string[] {
  const chips: string[] = [];
  if (filters.status !== 'all') chips.push(statusLabel(filters.status));
  if (filters.platform !== '') chips.push(filters.platform);
  return chips;
}

/** 「絞り込み」ボタンのバッジ。既定値からの差分のみ（並び順・q は数えない） */
export function activeFilterCount(filters: CollectedListFilters): number {
  let n = 0;
  if (filters.status !== EMPTY_COLLECTED_FILTERS.status) n += 1;
  if (filters.platform !== '') n += 1;
  return n;
}

/** ドロワーの「リセット」。status / platform / sort を既定へ戻し、検索語 q は残す */
export function resetFilters(filters: CollectedListFilters): CollectedListFilters {
  return { ...EMPTY_COLLECTED_FILTERS, q: filters.q };
}

/** 空状態の出し分け用: platform / q / status がすべて既定か（sort は見ない） */
export function isDefaultFilters(filters: CollectedListFilters): boolean {
  return (
    filters.platform === '' && filters.q === '' && filters.status === EMPTY_COLLECTED_FILTERS.status
  );
}
