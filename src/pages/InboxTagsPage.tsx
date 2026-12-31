import { useMemo, useState, type ReactNode } from 'react';
import { CenteredSpinner } from '@/components/common/CenteredSpinner';
import { ErrorBanner } from '@/components/common/ErrorBanner';
import { InboxStaleBanner } from '@/components/inbox/InboxStaleBanner';
import { TagHiddenList } from '@/components/inbox/tags/TagHiddenList';
import { TagInboxEmptyState } from '@/components/inbox/tags/TagInboxEmptyState';
import { TagInboxHeaderBar } from '@/components/inbox/tags/TagInboxHeaderBar';
import { TagInboxWorkspace } from '@/components/inbox/tags/TagInboxWorkspace';
import { TagSelectionBar } from '@/components/inbox/tags/TagSelectionBar';
import { Button } from '@/components/ui/button';
import { useMasterData } from '@/contexts/useMasterData';
import { useTagData } from '@/contexts/useTagData';
import { useTagInbox } from '@/hooks/inbox/tags/useTagInbox';
import { useKeySelection } from '@/hooks/inbox/useKeySelection';
import { useIsNarrowViewport } from '@/hooks/useIsNarrowViewport';
import { useTagCacheInvalidation } from '@/hooks/useTagCacheInvalidation';
import { api } from '@/services/api';
import { TAG_NAMES_LIMIT } from '@/services/api/inboxTagsApi';
import { buildTagMatchIndex } from '@/utils/tagInbox/similarTags';
import {
  filterTagInbox,
  tagPlatformOptions,
  type TagInboxFilters
} from '@/utils/tagInbox/tagInboxView';
import { FLUSH_PX_MASTER } from '@/utils/safeArea';

/**
 * タグの取り込み（`/inbox/tags`。admin 限定。認可の実体はサーバー側）。
 * 採録に出てくるがマスタに無いタグを、登録・別名・分ける・「出さない」のどれかに決める。
 * 登録・別名・分けるは、そのタグを採録に持つ登録済みの作品にもその場で付く。
 */
export default function InboxTagsPage() {
  const inbox = useTagInbox();
  const { allTags } = useTagData();
  const { platforms } = useMasterData();
  const invalidateTagCaches = useTagCacheInvalidation();
  const isNarrow = useIsNarrowViewport();
  const [filters, setFilters] = useState<TagInboxFilters>({
    hidden: false,
    platformId: null,
    bracketOnly: false,
    q: ''
  });
  const [bulkOpen, setBulkOpen] = useState(false);
  const [restoring, setRestoring] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { hidden } = filters;

  const items = useMemo(() => filterTagInbox(inbox.items, filters), [inbox.items, filters]);
  const names = useMemo(() => items.map(({ name }) => name), [items]);
  const selection = useKeySelection(names, TAG_NAMES_LIMIT);
  const listSelection = {
    active: selection.selectionMode,
    selected: selection.selected,
    toggle: selection.toggle
  };
  const matchIndex = useMemo(() => buildTagMatchIndex(allTags), [allTags]);
  const platformNames = useMemo(
    () => new Map(platforms.map(({ id, name }) => [Number(id), name])),
    [platforms]
  );
  const platformChoices = useMemo(
    () => tagPlatformOptions(inbox.items, platformNames),
    [inbox.items, platformNames]
  );
  const hiddenCount = inbox.items.filter((item) => item.hidden).length;

  const changeFilters = (next: Partial<TagInboxFilters>) => setFilters({ ...filters, ...next });
  const changeHidden = (next: boolean) => {
    selection.exit();
    changeFilters({ hidden: next });
  };
  const handleDecided = () => {
    setBulkOpen(false);
    selection.exit();
    inbox.reload();
    void invalidateTagCaches();
  };
  /** ほかの画面で先に登録されていることがあるので、一覧も今の姿にする */
  const handleFailed = (message: string) => {
    setError(message);
    inbox.reload();
  };
  const handleRestore = async (list: string[]) => {
    setRestoring(true);
    try {
      await api.hideInboxTags({ names: list, hidden: false });
      selection.exit();
      inbox.reload();
    } catch (err) {
      handleFailed(err instanceof Error ? err.message : '一覧に戻せませんでした');
    } finally {
      setRestoring(false);
    }
  };

  let body: ReactNode;
  if (inbox.error !== null) {
    body = <p className='py-16 text-center text-sm text-destructive'>{inbox.error}</p>;
  } else if (inbox.isLoading) {
    body = <CenteredSpinner />;
  } else if (items.length === 0) {
    body = (
      <TagInboxEmptyState
        filtered={filters.platformId !== null || filters.bracketOnly || filters.q.trim() !== ''}
        onClearFilters={() => changeFilters({ platformId: null, bracketOnly: false, q: '' })}
        hidden={hidden}
        hiddenCount={hiddenCount}
        onShowHidden={() => changeHidden(true)}
      />
    );
  } else if (hidden) {
    body = (
      <TagHiddenList
        items={items}
        platformNames={platformNames}
        selection={listSelection}
        busy={restoring}
        onRestore={(list) => void handleRestore(list)}
      />
    );
  } else {
    body = (
      <TagInboxWorkspace
        items={items}
        matchIndex={matchIndex}
        platformNames={platformNames}
        selection={listSelection}
        bulkOpen={bulkOpen}
        onBulkOpenChange={setBulkOpen}
        onDecided={handleDecided}
        onFailed={handleFailed}
      />
    );
  }

  const count = selection.selected.size;
  const selectBar = selection.selectionMode && (
    <TagSelectionBar count={count} onClear={selection.exit} onSelectAll={selection.selectAll}>
      {hidden ? (
        <Button
          type='button'
          size='sm'
          disabled={count === 0 || restoring}
          onClick={() => void handleRestore([...selection.selected])}
        >
          一覧に戻す
        </Button>
      ) : (
        isNarrow && (
          <Button type='button' size='sm' disabled={count === 0} onClick={() => setBulkOpen(true)}>
            決める
          </Button>
        )
      )}
    </TagSelectionBar>
  );

  return (
    <div className={`relative flex h-full flex-col gap-3 pt-5 ${FLUSH_PX_MASTER}`}>
      <TagInboxHeaderBar
        search={{
          q: filters.q,
          onCommit: (q) => changeFilters({ q }),
          placeholder: 'タグ名で検索'
        }}
        platforms={platformChoices}
        platformId={filters.platformId}
        onPlatformChange={(platformId) => changeFilters({ platformId })}
        bracketOnly={filters.bracketOnly}
        onBracketOnlyChange={(bracketOnly) => changeFilters({ bracketOnly })}
        onFilterReset={() => changeFilters({ platformId: null, bracketOnly: false })}
        shownCount={items.length}
        hidden={hidden}
        onHiddenChange={changeHidden}
        pendingCount={inbox.items.length - hiddenCount}
        hiddenCount={hiddenCount}
        onSelectMode={items.length > 0 ? selection.enter : null}
        selectBar={selectBar}
      />
      <div className='flex flex-col gap-0.5 max-lg:hidden'>
        <p className='text-sm font-semibold'>
          {hidden
            ? `出さないにしたタグ ${items.length.toLocaleString()} 件`
            : `未登録のタグ ${items.length.toLocaleString()} 件（採録の多い順）`}
        </p>
        <p className='text-xs text-muted-foreground'>
          {hidden
            ? '取り込みの一覧に出しません。戻すと未登録の一覧に並びます'
            : 'マスタに無いタグは、決めるまで作品に付きません'}
        </p>
      </div>
      <InboxStaleBanner onRefresh={inbox.refresh} />
      <div className='flex min-h-0 flex-1 flex-col'>{body}</div>
      <ErrorBanner error={error} onDismiss={() => setError(null)} />
    </div>
  );
}
