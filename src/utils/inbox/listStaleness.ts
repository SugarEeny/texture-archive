/**
 * 責務: 取り込み一覧の「古くなったかも」帯の状態遷移と文言（純粋関数）
 * 利用元: useInboxListStaleness
 * 注意: 切断中の変更はサーバーの再送（Last-Event-ID）が普段の合図として届けるので、再接続時の件数比較は持たない。
 */
export type ListStaleness = { kind: 'fresh' } | { kind: 'stale'; baseline: number | null };

export type ListStalenessAction =
  /** 他人の合図。snapshot は受けた瞬間の件数（取り直し前の値） */
  | { type: 'others'; snapshot: number | null }
  /** 「更新」を押した / 絞り込みが変わった */
  | { type: 'refreshed' }
  /** 更新に失敗したので押す前の状態へ戻す */
  | { type: 'restore'; state: ListStaleness };

export const FRESH_LIST_STALENESS: ListStaleness = { kind: 'fresh' };

export function listStalenessReducer(
  state: ListStaleness,
  action: ListStalenessAction
): ListStaleness {
  switch (action.type) {
    case 'others':
      if (state.kind === 'stale') return state;
      return { kind: 'stale', baseline: action.snapshot };
    case 'refreshed':
      return state.kind === 'fresh' ? state : FRESH_LIST_STALENESS;
    case 'restore':
      return action.state;
  }
}

/** 帯の文言を、数字だけ強調できるよう 3 つに分けて返す。増えた件数が分かるときだけ件数を出す */
export function staleMessageParts(
  baseline: number | null,
  current: number | null
): { before: string; count: number | null; after: string } {
  if (baseline !== null && current !== null && current - baseline > 0) {
    return { before: '新しく ', count: current - baseline, after: ' 件届きました' };
  }
  return { before: '一覧が更新されています', count: null, after: '' };
}

export function staleMessage(baseline: number | null, current: number | null): string {
  const { before, count, after } = staleMessageParts(baseline, current);
  return `${before}${count ?? ''}${after}`;
}
