import { useEffect, useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ContentsSearchBar } from './ContentsSearchBar';
import { ContentsControlButton } from './ContentsControlButton';
import { SelectionModeBar } from './SelectionModeBar';
import type { ContentsListScope } from '../../utils/contentsListScope';

interface ContentsPageHeaderProps {
  /** 'trash' なら選択モードバーを復元 / 完全削除へ差し替える */
  scope?: ContentsListScope;
  selectionMode: boolean;
  selectedCount: number;
  clearSelection: () => void;
  onBatchComplete: () => void;
  onBatchResetProgress: () => void;
  onBatchDelete: () => void;
  onBatchRestore?: () => void;
  onBatchPermanentDelete?: () => void;
}

export function ContentsPageHeader({
  scope,
  selectionMode,
  selectedCount,
  clearSelection,
  onBatchComplete,
  onBatchResetProgress,
  onBatchDelete,
  onBatchRestore,
  onBatchPermanentDelete
}: ContentsPageHeaderProps) {
  const [searchParams, setSearchParams] = useSearchParams();
  const searchQuery = searchParams.get('q') ?? '';

  const handleSearchChange = useCallback(
    (value: string) => {
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          if (value) next.set('q', value);
          else next.delete('q');
          return next;
        },
        { replace: true }
      );
    },
    [setSearchParams]
  );

  useEffect(() => {
    if (!selectionMode) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') clearSelection();
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [selectionMode, clearSelection]);

  if (selectionMode) {
    return (
      <SelectionModeBar
        scope={scope}
        selectedCount={selectedCount}
        onClear={clearSelection}
        onBatchComplete={onBatchComplete}
        onBatchResetProgress={onBatchResetProgress}
        onBatchDelete={onBatchDelete}
        onBatchRestore={onBatchRestore}
        onBatchPermanentDelete={onBatchPermanentDelete}
      />
    );
  }

  return (
    <ContentsSearchBar searchValue={searchQuery} onSearchChange={handleSearchChange}>
      <ContentsControlButton />
    </ContentsSearchBar>
  );
}
