import { useCallback, useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import { SortField, SortItem, SortOrder, SortState } from '../types/ui';

const VALID_FIELDS = new Set<SortField>([
  'date',
  'releaseDate',
  'price',
  'rating',
  'accessedAt',
  'title',
  'createdAt',
  'updatedAt',
  // list 絞り込み中のみ意味を持つが、ここに無いと URL から復元できない
  'listOrder',
  // ゴミ箱でのみ意味を持つ。同上の理由でここには載せる
  'deletedAt'
]);

function parseSortFromParams(params: URLSearchParams): SortState {
  const raw = params.get('sort');
  if (!raw) return [];
  return raw
    .split(',')
    .map((segment) => {
      const [field, order] = segment.split(':');
      if (!field || !order) return null;
      if (!VALID_FIELDS.has(field as SortField)) return null;
      if (order !== 'asc' && order !== 'desc') return null;
      return { field: field as SortField, order: order as SortOrder };
    })
    .filter((item): item is SortItem => item !== null);
}

function serializeSortState(state: SortState): string {
  return state.map((s) => `${s.field}:${s.order}`).join(',');
}

export function useSortState() {
  const [searchParams, setSearchParams] = useSearchParams();

  const sortState = useMemo(() => parseSortFromParams(searchParams), [searchParams]);

  const setSortState = useCallback(
    (next: SortState) => {
      setSearchParams(
        (prev) => {
          const p = new URLSearchParams(prev);
          if (next.length) p.set('sort', serializeSortState(next));
          else p.delete('sort');
          return p;
        },
        { replace: true }
      );
    },
    [setSearchParams]
  );

  const addField = useCallback(
    (field: SortField, order: SortOrder) => {
      if (sortState.some((s) => s.field === field)) return;
      setSortState([...sortState, { field, order }]);
    },
    [sortState, setSortState]
  );

  const removeField = useCallback(
    (field: SortField) => {
      setSortState(sortState.filter((s) => s.field !== field));
    },
    [sortState, setSortState]
  );

  const toggleOrder = useCallback(
    (field: SortField) => {
      setSortState(
        sortState.map((s) =>
          s.field === field ? { ...s, order: s.order === 'asc' ? 'desc' : 'asc' } : s
        )
      );
    },
    [sortState, setSortState]
  );

  const moveUp = useCallback(
    (index: number) => {
      if (index <= 0) return;
      const next = [...sortState];
      [next[index - 1], next[index]] = [next[index], next[index - 1]];
      setSortState(next);
    },
    [sortState, setSortState]
  );

  const moveDown = useCallback(
    (index: number) => {
      if (index >= sortState.length - 1) return;
      const next = [...sortState];
      [next[index], next[index + 1]] = [next[index + 1], next[index]];
      setSortState(next);
    },
    [sortState, setSortState]
  );

  const clearSort = useCallback(() => setSortState([]), [setSortState]);

  const sortCount = sortState.length;

  return {
    sortState,
    sortCount,
    setSortState,
    addField,
    removeField,
    toggleOrder,
    moveUp,
    moveDown,
    clearSort
  };
}
