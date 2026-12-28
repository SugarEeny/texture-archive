import { InboxFilterButton } from './InboxFilterButton';
import { CollectedFilterDrawer, type CollectedFilterDrawerProps } from './CollectedFilterDrawer';
import { activeFilterCount } from '../../utils/collected/collectedFilterSummary';

type Props = Omit<CollectedFilterDrawerProps, 'open' | 'onOpenChange'> & {
  className?: string;
};

/** 採録一覧の「絞り込み」ボタン。押すと CollectedFilterDrawer を開く */
export function CollectedFilterButton({ className, ...drawerProps }: Props) {
  return (
    <InboxFilterButton
      count={activeFilterCount(drawerProps.filters)}
      className={className}
      renderDrawer={(open, onOpenChange) => (
        <CollectedFilterDrawer {...drawerProps} open={open} onOpenChange={onOpenChange} />
      )}
    />
  );
}
