import { ListChecks, Plus } from 'lucide-react';
import {
  ContextMenuSub,
  ContextMenuSubContent,
  ContextMenuSubTrigger,
  ContextMenuCheckboxItem,
  ContextMenuItem,
  ContextMenuSeparator
} from '../ui/context-menu';
import { useContentLists } from '../../hooks/useContentLists';
import { setListItems } from '../../utils/contentListsStore';
import { openCreateContentListDialog } from '../../utils/contentListDialogStore';
import { ignoreContextMenuOpeningRelease } from './contentCardMenuActions';

interface Props {
  /** 単体なら [id]、選択モードの一括なら選択中の全 id */
  contentIds: number[];
  /**
   * ダイアログを開く直前に呼ぶ。メニューの outside shield を解放しないと、
   * 閉じた時に body の pointer-events が 'none' へ「復元」され全クリック不能になる
   * （docs/patterns.md「メニュー→モーダルの shield 解放」）
   */
  onBeforeOpenDialog?: () => void;
}

/**
 * 右クリックメニューの「マイリスト」サブメニュー。クリックで即時トグルし、
 * 保存ボタンもモーダルも挟まない（決定どおり）。
 *
 * **他ユーザーの共有リストは出さない** — 閲覧専用で項目を足せないため
 * （サーバーも owner 以外の items 書き込みを 403 で弾く）。
 */
export function ContentListSubMenu({ contentIds, onBeforeOpenDialog }: Props) {
  const { ownLists, countIncluded } = useContentLists();

  /** 全件入っていれば true / 一部だけなら 'indeterminate' */
  const resolveChecked = (listId: number): boolean | 'indeterminate' => {
    if (contentIds.length === 0) return false;
    const included = countIncluded(listId, contentIds);
    if (included === 0) return false;
    return included === contentIds.length ? true : 'indeterminate';
  };

  const handleToggle = (listId: number, checked: boolean | 'indeterminate') => {
    // 一部だけ入っている状態から押したら「全部入れる」に倒す
    void setListItems(listId, contentIds, checked !== true);
  };

  const handleCreate = () => {
    onBeforeOpenDialog?.();
    openCreateContentListDialog(contentIds);
  };

  return (
    <ContextMenuSub>
      <ContextMenuSubTrigger className='cursor-pointer gap-2'>
        <ListChecks size={14} />
        マイリスト
      </ContextMenuSubTrigger>
      <ContextMenuSubContent className='pointer-events-auto'>
        {ownLists.map((list) => {
          const checked = resolveChecked(list.id);
          return (
            <ContextMenuCheckboxItem
              key={list.id}
              checked={checked}
              onCheckedChange={() => handleToggle(list.id, checked)}
              onPointerUp={ignoreContextMenuOpeningRelease}
              className='cursor-pointer'
            >
              {list.name}
            </ContextMenuCheckboxItem>
          );
        })}
        {ownLists.length > 0 && <ContextMenuSeparator />}
        <ContextMenuItem
          className='cursor-pointer gap-2'
          onClick={handleCreate}
          onPointerUp={ignoreContextMenuOpeningRelease}
        >
          <Plus size={14} />
          新しいリストを作成…
        </ContextMenuItem>
      </ContextMenuSubContent>
    </ContextMenuSub>
  );
}
