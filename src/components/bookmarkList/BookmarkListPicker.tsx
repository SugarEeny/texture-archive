/**
 * 責務: ブックマークを入れるリストをチェック式で選ぶ中身（PC のポップオーバー / SP の下シート共用）
 * 利用元: BookmarkListAddButton
 * 依存: useBookmarkLists（一覧）/ useBookmarkListMembership（所属・追加・解除・作って追加）
 * 注意: 一覧取得の発火はサイドバー側。ここは購読するだけで ensure が dedup される。
 *       variant='sheet' は行を 52px（タッチ向け）にし、onDone があれば末尾に「完了」を出す。
 */
import { useMemo, useState } from 'react';
import { Check, Plus } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useBookmarkLists } from '../../hooks/useBookmarkLists';
import { useBookmarkListMembership } from '../../hooks/useBookmarkListMembership';
import type { BookmarkListItemMeta } from '../../types/bookmarkList';

interface Props {
  bookmarkId: number;
  meta?: BookmarkListItemMeta;
  /** 開いている間だけ所属を取る。既定は常に有効（マウント = 開いた時） */
  enabled?: boolean;
  variant?: 'popover' | 'sheet';
  /** 「完了」ボタン（SP のシート用） */
  onDone?: () => void;
}

export function BookmarkListPicker({
  bookmarkId,
  meta,
  enabled = true,
  variant = 'popover',
  onDone
}: Props) {
  const { bookmarkLists: allLists, isLoading: listsLoading } = useBookmarkLists();
  // 他人の共有リストは閲覧専用なので、追加先の候補に出さない
  const bookmarkLists = useMemo(() => allLists.filter((l) => l.isOwner), [allLists]);
  const { memberIds, isLoading, error, toggle, createAndAdd } = useBookmarkListMembership(
    bookmarkId,
    enabled,
    meta
  );
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const sheet = variant === 'sheet';
  const rowH = sheet ? 'h-[52px]' : 'h-9';

  const submit = async () => {
    const trimmed = name.trim();
    if (!trimmed || submitting) return;
    setSubmitting(true);
    const ok = await createAndAdd(trimmed);
    setSubmitting(false);
    if (ok) {
      setName('');
      setCreating(false);
    }
  };

  return (
    <div className='flex flex-col'>
      <div className='px-3 pb-1.5 pt-1 text-xs font-medium text-muted-foreground'>
        ブックマークリストに追加
      </div>
      {!listsLoading && bookmarkLists.length === 0 && (
        <p className='px-3 py-3 text-sm text-muted-foreground'>
          ブックマークリストがまだありません
        </p>
      )}
      {bookmarkLists.map((l) => {
        const on = memberIds.has(l.id);
        return (
          <button
            key={l.id}
            type='button'
            role='checkbox'
            aria-checked={on}
            disabled={isLoading}
            onClick={() => void toggle(l.id)}
            className={cn(
              'flex w-full items-center gap-3 rounded-md px-3 text-left text-sm hover:bg-accent disabled:opacity-60',
              rowH
            )}
          >
            <span
              className={cn(
                'flex size-4 shrink-0 items-center justify-center rounded-[4px] border',
                sheet && 'size-5',
                on ? 'border-primary bg-primary text-primary-foreground' : 'border-input'
              )}
            >
              {on && <Check className='size-3' aria-hidden />}
            </span>
            <span className='min-w-0 flex-1 truncate'>{l.name}</span>
            <span className='text-xs tabular-nums text-muted-foreground'>{l.itemCount}</span>
          </button>
        );
      })}
      {error && (
        <p role='alert' className='px-3 py-1.5 text-xs text-destructive'>
          {error}
        </p>
      )}
      <div className='mx-1 my-1.5 h-px bg-border' />
      {creating ? (
        <form
          className='flex items-center gap-2 px-2 pb-1'
          onSubmit={(e) => {
            e.preventDefault();
            void submit();
          }}
        >
          <Input
            autoFocus
            aria-label='リスト名'
            value={name}
            maxLength={50}
            onChange={(e) => setName(e.target.value)}
            placeholder='リスト名'
            className='h-9'
          />
          <Button type='submit' size='sm' disabled={!name.trim() || submitting}>
            作成
          </Button>
        </form>
      ) : (
        <button
          type='button'
          onClick={() => setCreating(true)}
          className={cn(
            'flex w-full items-center gap-3 rounded-md px-3 text-left text-sm text-primary hover:bg-accent',
            rowH
          )}
        >
          <Plus className='size-4' aria-hidden />
          新しいリストを作る
        </button>
      )}
      {onDone && (
        <Button className='mt-3 w-full' size='lg' onClick={onDone}>
          完了
        </Button>
      )}
    </div>
  );
}
