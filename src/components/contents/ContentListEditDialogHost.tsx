import { useState, useEffect, useSyncExternalStore } from 'react';
import { DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { UnifiedModal } from '../UnifiedModal';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { ViewIconPicker } from '../Sidebar/ViewIconPicker';
import { DEFAULT_VIEW_ICON } from '../../utils/viewIcons';
import { isImeKeyEvent } from '../../utils/imeGuard';
import { useContentLists } from '../../hooks/useContentLists';
import { setListItems } from '../../utils/contentListsStore';
import {
  subscribeContentListDialog,
  getContentListDialogState,
  closeContentListDialog
} from '../../utils/contentListDialogStore';

/**
 * マイリストの作成 / 編集ダイアログを**アプリ全体で1つだけ**描画するホスト。
 * AppLayout 直下に置き、カード・サイドバー・詳細ページ・ビューアーのどこからでも
 * contentListDialogStore 経由で開く（理由はストア側の JSDoc を参照）。
 *
 * このコンポーネントが useContentLists を呼ぶため、**アプリ起動時のマイリスト取得の
 * 発火点も兼ねている**（サイドバーのマイリストセクションも同じフックを使うが、
 * ストア側で dedup されるので二重取得にはならない）。
 *
 * 注意: ビューアーの回転サーフェス内から開いても、UnifiedModal は body ポータルなので
 * 回転しない向きで出る（既存の設定モーダルと同じ挙動）。仕様として許容している。
 */
export function ContentListEditDialogHost() {
  const dialog = useSyncExternalStore(subscribeContentListDialog, getContentListDialogState);
  const { lists, create, update } = useContentLists();

  const [name, setName] = useState('');
  const [icon, setIcon] = useState<string>(DEFAULT_VIEW_ICON);
  const [isShared, setIsShared] = useState(false);

  const editing = dialog.mode === 'edit' ? lists.find((l) => l.id === dialog.listId) : undefined;
  const open = dialog.mode !== 'closed';

  useEffect(() => {
    /* eslint-disable react-hooks/set-state-in-effect -- ダイアログ open 時の入力リセット */
    if (dialog.mode === 'create') {
      setName('');
      setIcon(DEFAULT_VIEW_ICON);
      setIsShared(false);
    } else if (dialog.mode === 'edit' && editing) {
      setName(editing.name);
      setIcon(editing.icon || DEFAULT_VIEW_ICON);
      setIsShared(editing.isShared);
    }
    /* eslint-enable react-hooks/set-state-in-effect */
  }, [dialog.mode, editing]);

  const handleConfirm = async () => {
    const trimmed = name.trim();
    if (!trimmed) return;

    if (dialog.mode === 'create') {
      const created = await create(trimmed, icon);
      // 作成できたときだけ、開いた導線が持っていた作品を入れる
      if (created && dialog.contentIds.length > 0) {
        void setListItems(created.id, dialog.contentIds, true);
      }
      if (created && isShared) update(created.id, { isShared: true });
    } else if (dialog.mode === 'edit' && editing) {
      update(editing.id, { name: trimmed, icon, isShared });
    }
    closeContentListDialog();
  };

  const handleOpenChange = (next: boolean) => {
    if (!next) closeContentListDialog();
  };

  return (
    <UnifiedModal
      open={open}
      onOpenChange={handleOpenChange}
      className='w-full space-y-4 p-6 sm:max-w-sm'
    >
      <DialogHeader>
        <DialogTitle>{dialog.mode === 'edit' ? 'リストを編集' : '新しいリスト'}</DialogTitle>
      </DialogHeader>
      <ViewIconPicker value={icon} onChange={setIcon} />
      <div className='py-2'>
        <Input
          aria-label='リスト名'
          value={name}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !isImeKeyEvent(e)) void handleConfirm();
          }}
          autoFocus
        />
      </div>
      <label className='flex items-center justify-between gap-3 text-sm'>
        <span>
          <span className='block'>他のユーザーに共有する</span>
          <span className='block text-xs text-muted-foreground'>
            共有すると他のユーザーも中身を見られます（編集はできません）
          </span>
        </span>
        <Switch checked={isShared} onCheckedChange={setIsShared} />
      </label>
      <DialogFooter>
        <Button variant='outline' onClick={() => closeContentListDialog()}>
          キャンセル
        </Button>
        <Button onClick={() => void handleConfirm()} disabled={!name.trim()}>
          {dialog.mode === 'edit' ? '保存' : '作成'}
        </Button>
      </DialogFooter>
    </UnifiedModal>
  );
}
