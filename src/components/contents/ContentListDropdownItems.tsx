import { Plus, Check, Minus } from 'lucide-react';
import { DropdownMenuItem, DropdownMenuSeparator } from '@/components/ui/dropdown-menu';
import { useContentLists } from '../../hooks/useContentLists';
import { setListItems } from '../../utils/contentListsStore';
import { openCreateContentListDialog } from '../../utils/contentListDialogStore';

interface Props {
  /** 単体なら [id]、一括なら選択中の全 id */
  contentIds: number[];
}

/**
 * DropdownMenu 版のマイリスト項目群（詳細ページ・選択モードバー・音声ビューアーで共用）。
 * 回転サーフェス内のビューアーは Radix Portal が使えないため ViewerListMenu が別に持つ。
 *
 * 全件入っていれば✓、一部だけなら − で区別し、押すと「全部入れる / 全部外す」に倒す。
 * 続けて別のリストにも入れられるよう、項目を選んでもメニューを閉じない。
 *
 * **他ユーザーの共有リストは出さない**（項目を足せずサーバーも 403 で弾く）。
 */
export function ContentListDropdownItems({ contentIds }: Props) {
  const { ownLists, countIncluded } = useContentLists();

  return (
    <>
      {ownLists.map((list) => {
        const included = countIncluded(list.id, contentIds);
        const all = contentIds.length > 0 && included === contentIds.length;
        return (
          <DropdownMenuItem
            key={list.id}
            className='gap-2'
            onSelect={(e) => {
              e.preventDefault();
              void setListItems(list.id, contentIds, !all);
            }}
          >
            {all ? (
              <Check className='size-4' aria-hidden />
            ) : included > 0 ? (
              <Minus className='size-4' aria-hidden />
            ) : (
              <span className='size-4' aria-hidden />
            )}
            {list.name}
          </DropdownMenuItem>
        );
      })}
      {ownLists.length > 0 && <DropdownMenuSeparator />}
      <DropdownMenuItem className='gap-2' onSelect={() => openCreateContentListDialog(contentIds)}>
        <Plus className='size-4' />
        新しいリストを作成…
      </DropdownMenuItem>
    </>
  );
}
