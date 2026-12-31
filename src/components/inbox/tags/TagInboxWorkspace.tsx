import { useMemo } from 'react';
import { DialogTitle } from '@/components/ui/dialog';
import { useTagData } from '../../../contexts/useTagData';
import {
  useInboxDetailView,
  type InboxDetailViewOptions
} from '../../../hooks/inbox/useInboxDetailView';
import type { TagInboxItem } from '../../../services/api/inboxTagsApi';
import type { TagMatchIndex } from '../../../utils/tagInbox/similarTags';
import { neighborOf } from '../../../utils/tagInbox/tagInboxView';
import { UnifiedModal } from '../../UnifiedModal';
import { PayeeDetailScreen } from '../creators/PayeeDetailScreen';
import { TagDecisionPanel } from './TagDecisionPanel';
import { TagInboxList, type TagListSelection } from './TagInboxList';

const DETAIL_OPTIONS: InboxDetailViewOptions<TagInboxItem, string> = {
  param: 'tag',
  parse: (raw) => raw || null,
  keyOf: (item) => item.name,
  serialize: (key) => key
};

interface Props {
  items: readonly TagInboxItem[];
  matchIndex: TagMatchIndex;
  platformNames: ReadonlyMap<number, string>;
  selection: TagListSelection;
  /** SP: 選んだタグをどうするか決める窓 */
  bulkOpen: boolean;
  onBulkOpenChange: (open: boolean) => void;
  onDecided: () => void;
  onFailed: (message: string) => void;
}

/**
 * 未登録のタグの一覧と右パネル。**一覧の読み込みが済み、1 件以上あるときだけ描く**
 * （`useInboxDetailView` は PC で `?tag=` を読んだら外すので、空の一覧の間に呼ぶと初期選択が失われる）。
 * SP は行を押すと詳細を全画面で重ね、選択モードでは窓で決める。
 */
export function TagInboxWorkspace({
  items,
  matchIndex,
  platformNames,
  selection,
  bulkOpen,
  onBulkOpenChange,
  onDecided,
  onFailed
}: Props) {
  const detail = useInboxDetailView(items, true, DETAIL_OPTIONS);
  const { isNarrow } = detail;
  const { isLoaded } = useTagData();
  const current = items.find(({ name }) => name === detail.selectedId) ?? null;
  const picked = useMemo(
    () => items.filter(({ name }) => selection.selected.has(name)),
    [items, selection.selected]
  );

  const shared = { matchIndex, platformNames, onFailed };
  const handleOneDecided = () => {
    const next = current && neighborOf(items, current.name);
    // 一覧を取り直す前に次へ移る（決めた行が消えてからだと、先頭へ戻ってしまう）
    if (next) detail.moveTo(next);
    else detail.close();
    onDecided();
  };
  const single = current && (
    <TagDecisionPanel
      // 「どうするか」の初期値はタグのマスタから決まるので、一覧より後に届いたら 1 回だけ作り直す
      key={`${isLoaded}:${current.name}`}
      items={[current]}
      bulk={false}
      onDecided={handleOneDecided}
      {...shared}
    />
  );
  const bulk =
    picked.length > 0 ? (
      <TagDecisionPanel
        items={picked}
        bulk
        fixedFooter={isNarrow}
        onDecided={onDecided}
        {...shared}
      />
    ) : (
      <p className='text-sm text-muted-foreground max-lg:p-4'>
        まとめて決めるタグを、一覧から選んでください
      </p>
    );

  return (
    <>
      {/* SP で詳細を開いている間は一覧側を操作不可にする */}
      <div
        inert={detail.detailOpen}
        className='grid min-h-0 flex-1 grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_400px]'
      >
        <TagInboxList
          items={items}
          matchIndex={matchIndex}
          platformNames={platformNames}
          currentName={isNarrow ? null : detail.selectedId}
          onOpen={isNarrow ? detail.open : detail.select}
          selection={selection}
          showChevron={isNarrow}
        />
        {!isNarrow && (
          <aside className='mb-4 max-h-full self-start overflow-y-auto rounded-xl border border-border bg-card p-4'>
            {selection.active ? bulk : single}
          </aside>
        )}
      </div>
      {isNarrow && detail.detailOpen && current && (
        <PayeeDetailScreen title={current.name} ariaLabel='タグの詳細' onBack={detail.close}>
          <div className='pb-[max(1rem,env(safe-area-inset-bottom))]'>{single}</div>
        </PayeeDetailScreen>
      )}
      {isNarrow && (
        <UnifiedModal
          open={bulkOpen && selection.active}
          onOpenChange={onBulkOpenChange}
          className='flex max-h-full w-full flex-col'
        >
          <DialogTitle className='sr-only'>選んだタグをどうするか</DialogTitle>
          {bulk}
        </UnifiedModal>
      )}
    </>
  );
}
