import { useSyncExternalStore } from 'react';
import { ViewEditDialog } from '../Sidebar/ViewEditDialog';
import { DestructiveConfirmDialog } from '../common/DestructiveConfirmDialog';
import { useBookmarkLists } from '../../hooks/useBookmarkLists';
import {
  subscribeBookmarkListDialog,
  getBookmarkListDialogState,
  closeBookmarkListDialog
} from '../../utils/bookmarkListDialogStore';

/** ブックマークリストの既定アイコン（VIEW_ICON_KEYS にある 'bookmark'） */
const DEFAULT_BOOKMARK_LIST_ICON = 'bookmark';

/** 共有スイッチの説明（見える範囲はプレイリストと違うのでここで書く） */
const SHARING_DESCRIPTION =
  '共有すると他のユーザーも中身を見られます（編集はできません）。年齢制限で見られない作品の項目は、その人には表示されません。ブックマークのコメントも見えます。';

/**
 * ブックマークリストの作成 / 編集 / 削除ダイアログを**アプリ全体で1つだけ**描画するホスト。
 * AppProviders に置き、bookmarkListDialogStore 経由でどこからでも開く
 * （メニューの中に置くとアンマウントと同時に消えるため。理由はストア側の JSDoc）。
 * このコンポーネントが useBookmarkLists を呼ぶので、起動時の一覧取得の発火点も兼ねる。
 */
export function BookmarkListDialogHost() {
  const dialog = useSyncExternalStore(subscribeBookmarkListDialog, getBookmarkListDialogState);
  const { bookmarkLists, create, update, remove } = useBookmarkLists();

  const targetId = dialog.mode === 'edit' || dialog.mode === 'delete' ? dialog.listId : undefined;
  const target = targetId != null ? bookmarkLists.find((l) => l.id === targetId) : undefined;

  const handleOpenChange = (next: boolean) => {
    if (!next) closeBookmarkListDialog();
  };

  if (dialog.mode === 'delete') {
    return (
      <DestructiveConfirmDialog
        open
        heading='ブックマークリストを削除'
        body={[
          `「${target?.name ?? ''}」を削除します。リストの並びは元に戻せません（ブックマークそのものは消えません）。`
        ]}
        warning={null}
        confirmLabel='削除'
        onConfirm={() => {
          if (target) void remove(target.id);
          closeBookmarkListDialog();
        }}
        onCancel={closeBookmarkListDialog}
      />
    );
  }

  if (dialog.mode === 'create') {
    return (
      <ViewEditDialog
        open
        onOpenChange={handleOpenChange}
        currentName=''
        currentIcon={DEFAULT_BOOKMARK_LIST_ICON}
        title='新しいブックマークリスト'
        inputLabel='ブックマークリスト名'
        confirmLabel='作成'
        sharing={{ initial: false, description: SHARING_DESCRIPTION }}
        onConfirm={({ name, icon, isShared }) => void create(name, icon, isShared)}
      />
    );
  }

  return (
    <ViewEditDialog
      open={dialog.mode === 'edit' && !!target}
      onOpenChange={handleOpenChange}
      currentName={target?.name ?? ''}
      currentIcon={target?.icon ?? DEFAULT_BOOKMARK_LIST_ICON}
      title='ブックマークリストを編集'
      inputLabel='ブックマークリスト名'
      sharing={{ initial: target?.isShared ?? false, description: SHARING_DESCRIPTION }}
      onConfirm={(patch) => target && void update(target.id, patch)}
    />
  );
}
