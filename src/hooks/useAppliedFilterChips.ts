import { useCallback, useMemo } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { useMasterData } from '../contexts/useMasterData';
import { useContentLists } from './useContentLists';
import { useFilterRedirects } from './useFilterRedirects';
import { useFilterState } from './useFilterState';
import { useFilterTagData } from './useFilterTagData';
import {
  buildAppliedFilterChips,
  findMissingFilterIds,
  type AppliedFilterChip
} from '../utils/contentsFilter/appliedFilterChips';

/**
 * 「適用中」チップ列の材料を集めてチップへ組む。
 *
 * 欠番（マスタから消えた id）の統合先は、ここで useFilterRedirects を 1 回だけ呼んで引く。
 * `removeChip` は patch を setFilter へ 1 回だけ渡す（setSearchParams の関数更新は
 * 同一タックでは合成されないため、複数回に分けない）。
 */
export function useAppliedFilterChips() {
  const { filterState, activeFilterCount, setFilter } = useFilterState();
  const { allTags } = useFilterTagData();
  const { platforms, contentTypes, maturityRatings } = useMasterData();
  const { lists, isLoaded: listsLoaded } = useContentLists();
  const { isAdmin } = useAuth();

  const missing = useMemo(
    () => findMissingFilterIds({ filterState, tags: allTags, platforms, lists, listsLoaded }),
    [filterState, allTags, platforms, lists, listsLoaded]
  );
  const redirects = useFilterRedirects({
    tagIds: [...missing.includeTags, ...missing.excludeTags],
    platformIds: missing.platforms
  });

  const chips = useMemo(
    () =>
      buildAppliedFilterChips({
        filterState,
        tags: allTags,
        platforms,
        contentTypes,
        maturityRatings,
        lists,
        listsLoaded,
        redirects,
        isAdmin
      }),
    [
      filterState,
      allTags,
      platforms,
      contentTypes,
      maturityRatings,
      lists,
      listsLoaded,
      redirects,
      isAdmin
    ]
  );

  const removeChip = useCallback(
    (chip: AppliedFilterChip) => {
      setFilter(chip.patch);
    },
    [setFilter]
  );

  return { chips, count: activeFilterCount, removeChip };
}
