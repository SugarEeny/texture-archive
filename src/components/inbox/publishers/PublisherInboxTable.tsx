import { memo, useMemo } from 'react';
import { cn } from '@/lib/utils';
import type { PublisherInboxItem } from '../../../services/api/inboxPublishersApi';
import { publisherFillFor } from '../../../utils/publishers/publisherFillFor';
import type { PublisherSelection } from '../../../utils/publishers/publisherInboxView';
import {
  PublisherInboxRow,
  type PublisherOptionLike,
  type PublisherRowHandlers
} from './PublisherInboxRow';

/** 行ごとの状態の引き当て（`usePublisherChoices` / `usePublisherConfirm` の関数をそのまま渡す） */
export interface PublisherRowState {
  selectionOf: (item: PublisherInboxItem) => PublisherSelection | null;
  errorOf: (item: PublisherInboxItem) => string | null;
  canConfirm: (item: PublisherInboxItem) => boolean;
  isBusy: (item: PublisherInboxItem) => boolean;
}

interface Props {
  items: readonly PublisherInboxItem[];
  options: readonly PublisherOptionLike[];
  optionsLoaded: boolean;
  state: PublisherRowState;
  handlers: PublisherRowHandlers;
  /** 選択モード（行頭にチェック列）。無ければ通常表示 */
  checks?: { active: boolean; isSelected: (id: number) => boolean };
}

const HEADER_CELL = 'text-[11px] font-bold uppercase tracking-[0.08em] text-muted-foreground';

/**
 * 「届いたパブリッシャー」の表。この要素が `@container` で、行（`PublisherInboxRow`）が幅に応じて
 * 表 / 3 段カードに切り替わる。狭いときは見出し行を隠す。
 */
export const PublisherInboxTable = memo(function PublisherInboxTable({
  items,
  options,
  optionsLoaded,
  state,
  handlers,
  checks
}: Props) {
  const selectMode = checks?.active ?? false;
  // 選択肢の引き当ては Map で（行ごとの find をしない）
  const targets = useMemo(() => new Map(options.map((o) => [o.id, o])), [options]);
  return (
    <div className='@container'>
      <div
        className={cn(
          'grid gap-4 border-b border-border px-4 py-2 @max-4xl:hidden',
          selectMode
            ? 'grid-cols-[20px_40px_minmax(0,1fr)_72px_280px_128px_64px]'
            : 'grid-cols-[40px_minmax(0,1fr)_72px_280px_128px_154px]'
        )}
      >
        {selectMode && <span />}
        <span className={`${HEADER_CELL} col-span-2`}>パブリッシャー</span>
        <span className={HEADER_CELL}>サイト</span>
        <span className={HEADER_CELL}>対応先</span>
        <span className={HEADER_CELL}>反映内容</span>
        <span />
      </div>
      {items.map((item) => {
        const selection = state.selectionOf(item);
        return (
          <PublisherInboxRow
            key={item.profileId}
            item={item}
            selection={selection}
            fill={publisherFillFor(item, selection, targets)}
            options={options}
            optionsLoaded={optionsLoaded}
            canConfirm={state.canConfirm(item)}
            busy={state.isBusy(item)}
            error={state.errorOf(item)}
            selectMode={selectMode}
            checked={checks?.isSelected(item.profileId) ?? false}
            {...handlers}
          />
        );
      })}
    </div>
  );
});
