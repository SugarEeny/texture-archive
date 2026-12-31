import type { ImportPicks } from '@/hooks/folderImport/useImportPicks';
import type { FolderImportFilters } from '@/hooks/folderImport/useFolderImportItems';
import type { FolderImportCountsDto } from '@/types/folderImport';
import { IMPORT_KIND_LABELS } from '@/utils/folderImport/importItemView';
import type { MatchAction } from './MatchToolbar';

interface Context {
  filters: FolderImportFilters;
  counts: FolderImportCountsDto | null;
  picks: ImportPicks;
  selectAll: (kind: 'id' | 'title', selected: boolean) => void;
  /** バリアントの案をまとめて確定する */
  confirmVariants: (kind: 'id' | 'title', expected: number) => void;
}

/** いまの区分で、まとめてできること */
export function matchBulkActions({
  filters,
  counts,
  picks,
  selectAll,
  confirmVariants
}: Context): MatchAction[] {
  const { kind, q, scanId } = filters;
  const selectLabel = (target: 'id' | 'title') => `${IMPORT_KIND_LABELS[target]}をすべて選ぶ`;
  if (kind === 'all') {
    return (['id', 'title'] as const)
      .filter((target) => (counts?.byKind[target] ?? 0) > 0)
      .map((target) => ({
        label: selectLabel(target),
        onSelect: () => selectAll(target, true)
      }));
  }
  if (kind === 'id' || kind === 'title') {
    const proposals = counts?.proposals[kind] ?? 0;
    const confirm = {
      label: `バリアントの案をすべて確定（${proposals.toLocaleString()} 作品）`,
      onSelect: () => confirmVariants(kind, proposals)
    };
    return [
      ...(proposals > 0 ? [confirm] : []),
      { label: selectLabel(kind), onSelect: () => selectAll(kind, true) },
      { label: 'すべて外す', onSelect: () => selectAll(kind, false) }
    ];
  }
  if (kind === 'waiting' || kind === 'none') {
    const count = counts?.undecided[kind] ?? 0;
    if (count === 0) return [];
    return [
      {
        label: `未決定の${IMPORT_KIND_LABELS[kind]}をすべて選ぶ`,
        onSelect: () => picks.pickAll({ kind, q, scanId, count })
      }
    ];
  }
  return [];
}
