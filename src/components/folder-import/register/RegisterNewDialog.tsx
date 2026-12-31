import { useCallback, useEffect, useMemo, useState } from 'react';
import { TabChip } from '@/components/common/TabChip';
import { Button } from '@/components/ui/button';
import { UnifiedModal } from '@/components/UnifiedModal';
import { useFolderImportItems } from '@/hooks/folderImport/useFolderImportItems';
import { isInPickAll, type ImportPicks } from '@/hooks/folderImport/useImportPicks';
import { useOwnerOptions } from '@/hooks/folderImport/useOwnerOptions';
import { api } from '@/services/api';
import type { FolderImportItemDto, ImportMatchKind } from '@/types/folderImport';
import { IMPORT_KIND_LABELS } from '@/utils/folderImport/importItemView';
import { resolveOwner, type OwnerDraft } from '@/utils/folderImport/newOwnerDraft';
import { editedTitleRows, withEditedTitle } from '@/utils/folderImport/newTitles';
import { Eyebrow } from '../Eyebrow';
import { NewTitleList } from './NewTitleList';
import { OwnerField } from './OwnerField';

/** 新規登録へ回すもの。1 件だけのときも、選んだもののときも同じ形にする */
export type RegisterNewSource = Pick<ImportPicks, 'count' | 'items' | 'all' | 'toSelection'>;

interface TitleProps {
  edited: ReadonlyMap<number, string>;
  onChange: (item: FolderImportItemDto, title: string) => void;
}

/** 選んだ行の題名。区分が混ざっているときだけ、区分で絞れる */
function PickedTitles({ items, ...props }: TitleProps & { items: FolderImportItemDto[] }) {
  const [kind, setKind] = useState<ImportMatchKind | null>(null);
  const counts = useMemo(() => {
    const byKind = new Map<ImportMatchKind, number>();
    for (const item of items) byKind.set(item.matchKind, (byKind.get(item.matchKind) ?? 0) + 1);
    return [...byKind];
  }, [items]);
  const shown = kind === null ? items : items.filter((item) => item.matchKind === kind);
  return (
    <>
      {counts.length > 1 && (
        <div role='tablist' aria-label='題名の絞り込み' className='flex gap-1 overflow-x-auto'>
          <TabChip
            label='すべて'
            count={items.length}
            active={kind === null}
            onSelect={() => setKind(null)}
          />
          {counts.map(([value, count]) => (
            <TabChip
              key={value}
              label={IMPORT_KIND_LABELS[value]}
              count={count}
              active={kind === value}
              onSelect={() => setKind(value)}
            />
          ))}
        </div>
      )}
      <div className='min-h-0 flex-1'>
        <NewTitleList items={shown} {...props} />
      </div>
    </>
  );
}

/** 区分まるごとの題名。続きは下まで送ったときに読む */
function AllTitles({ all, ...props }: TitleProps & { all: NonNullable<ImportPicks['all']> }) {
  const list = useFolderImportItems({ ...all, sort: 'path' });
  const items = useMemo(
    () => list.items.filter((item) => isInPickAll(item, all.kind)),
    [list.items, all.kind]
  );
  const { hasMore, isLoadingMore, loadMore } = list;
  // 決めた件ばかりのページだと 1 行も出ず、「下まで送ったら続き」が始まらない
  useEffect(() => {
    if (items.length === 0 && hasMore && !isLoadingMore) loadMore();
  }, [items.length, hasMore, isLoadingMore, loadMore]);
  return (
    <div className='min-h-0 flex-1'>
      {list.error !== null && <p className='text-xs text-destructive'>{list.error}</p>}
      <NewTitleList items={items} onLoadMore={loadMore} {...props} />
    </div>
  );
}

interface Props {
  source: RegisterNewSource;
  /** 購入の作品だけなら true（サークルを持ち主にできる） */
  canUsePublisher: boolean;
  onClose: () => void;
  onRegistered: () => void;
}

/**
 * 採録の無い作品を、持ち主と題名を決めて新規登録の対象に入れる（承認済みの案 b）。
 * ここではまだ取り込まない。
 */
export function RegisterNewDialog({ source, canUsePublisher, onClose, onRegistered }: Props) {
  const { count, items, all, toSelection } = source;
  const [draft, setDraft] = useState<OwnerDraft>({
    kind: canUsePublisher ? 'publisher' : 'author',
    name: '',
    pickedId: null
  });
  const [edited, setEdited] = useState<ReadonlyMap<number, string>>(new Map());
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const options = useOwnerOptions(draft.kind);
  const { owner } = resolveOwner(draft, options.data);

  const handleTitle = useCallback(
    (item: FolderImportItemDto, title: string) =>
      setEdited((prev) => withEditedTitle(prev, item, title)),
    []
  );
  const handleSubmit = async () => {
    if (owner === null || isSaving) return;
    setIsSaving(true);
    try {
      await api.registerFolderImportItemsAsNew({
        ...toSelection(),
        owner,
        titles: editedTitleRows(edited)
      });
      onRegistered();
    } catch (err) {
      setError(err instanceof Error ? err.message : '新規登録の対象にできませんでした');
      setIsSaving(false);
    }
  };
  const countLabel = count.toLocaleString();
  const titleProps = { edited, onChange: handleTitle };

  return (
    <UnifiedModal
      open
      onOpenChange={(open) => !open && !isSaving && onClose()}
      closeOnBackdropClick={false}
      className='flex h-170 max-h-full w-260 max-w-full flex-col overflow-hidden'
    >
      <div className='border-b border-border px-6 py-4 max-lg:px-4'>
        <h2 className='text-base font-semibold'>{countLabel} 件を新規の作品として登録</h2>
        <p className='text-xs font-medium text-muted-foreground'>
          ここではまだ取り込みません。取り込みの対象に加えます
        </p>
      </div>
      <div className='flex min-h-0 flex-1 max-lg:flex-col max-lg:overflow-y-auto'>
        <div className='flex w-85 shrink-0 flex-col gap-3 overflow-y-auto border-border px-6 py-4 max-lg:w-full max-lg:overflow-visible max-lg:border-b max-lg:px-4 lg:border-r'>
          <OwnerField
            count={count}
            draft={draft}
            onChange={setDraft}
            options={options.data}
            error={options.error}
            canUsePublisher={canUsePublisher}
          />
          <p className='text-xs font-medium text-muted-foreground'>
            後から採録が届くと、仮の題名と「不明」のままの項目だけを置き換えます。ID
            の無いものは、先に作品の取り込み画面で採録と結びつけてください
          </p>
        </div>
        <div className='flex min-w-0 flex-1 flex-col gap-2 px-5 py-4 max-lg:min-h-80 max-lg:shrink-0 max-lg:px-3'>
          <Eyebrow>題名（ファイル名から読んだもの・直せます）</Eyebrow>
          {all === null ? (
            <PickedTitles items={items} {...titleProps} />
          ) : (
            <AllTitles all={all} {...titleProps} />
          )}
        </div>
      </div>
      <div className='flex flex-wrap items-center justify-end gap-2 border-t border-border px-6 py-3 max-lg:px-4'>
        {error !== null && (
          <p role='alert' className='mr-auto text-xs font-medium text-destructive'>
            {error}
          </p>
        )}
        <Button type='button' variant='outline' disabled={isSaving} onClick={onClose}>
          キャンセル
        </Button>
        <Button
          type='button'
          disabled={owner === null || isSaving}
          onClick={() => void handleSubmit()}
        >
          {countLabel} 件を新規登録へ回す
        </Button>
      </div>
    </UnifiedModal>
  );
}
