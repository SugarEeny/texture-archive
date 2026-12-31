import { useMemo } from 'react';
import { useKeySelection } from '../useKeySelection';

/** パブリッシャー一覧の複数選択（削除用）。選択は profileId の集合 */
export function usePublisherSelection(visibleItems: readonly { profileId: number }[]) {
  const visibleIds = useMemo(() => visibleItems.map((i) => i.profileId), [visibleItems]);
  const { selected, ...rest } = useKeySelection(visibleIds);
  return {
    ...rest,
    selectedIds: selected,
    selectedCount: selected.size,
    isSelected: (id: number) => selected.has(id)
  };
}
