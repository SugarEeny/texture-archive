import { useState, useEffect, useSyncExternalStore } from 'react';
import { DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { UnifiedModal } from '../UnifiedModal';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { ViewIconPicker } from '../Sidebar/ViewIconPicker';
import { ShareSwitchField } from '../common/ShareSwitchField';
import { isImeKeyEvent } from '../../utils/imeGuard';
import { usePlaylists } from '../../hooks/usePlaylists';
import { api } from '../../services/api';
import { syncPlaylistItemCount } from '../../utils/playlistsStore';
import { logger } from '../../utils/logger';
import {
  subscribePlaylistDialog,
  getPlaylistDialogState,
  closePlaylistDialog
} from '../../utils/playlistDialogStore';

/** プレイリストの既定アイコン。VIEW_ICON_KEYS に新しいキーは足さない（ピッカーの列が崩れる） */
const DEFAULT_PLAYLIST_ICON = 'headphones';

/**
 * プレイリストの作成 / 編集 / 削除ダイアログを**アプリ全体で1つだけ**描画するホスト。
 * AppLayout 直下に置き、サイドバー・カードメニュー・キューパネルのどこからでも
 * playlistDialogStore 経由で開く（理由はストア側の JSDoc を参照）。
 *
 * このコンポーネントが usePlaylists を呼ぶため、**アプリ起動時のプレイリスト取得の
 * 発火点も兼ねている**（サイドバーの節も同じフックを使うが、ストア側で dedup される）。
 */
export function PlaylistEditDialogHost() {
  const dialog = useSyncExternalStore(subscribePlaylistDialog, getPlaylistDialogState);
  const { playlists, create, update, remove } = usePlaylists();

  const [name, setName] = useState('');
  const [icon, setIcon] = useState<string>(DEFAULT_PLAYLIST_ICON);
  const [isShared, setIsShared] = useState(false);

  /**
   * 同名のプレイリストが既にあるか。DB に (userId, name) の一意制約は張らない
   * （同じ名前を許す運用はありうる）ので、作る前に気づけるようにここで知らせるだけ
   */
  const duplicateName =
    dialog.mode === 'create' &&
    name.trim() !== '' &&
    playlists.some((p) => p.isOwner && p.name === name.trim());

  const targetId =
    dialog.mode === 'edit' || dialog.mode === 'delete' ? dialog.playlistId : undefined;
  const target = targetId != null ? playlists.find((p) => p.id === targetId) : undefined;

  useEffect(() => {
    /* eslint-disable react-hooks/set-state-in-effect -- ダイアログ open 時の入力リセット */
    if (dialog.mode === 'create') {
      setName(dialog.suggestedName ?? '');
      setIcon(DEFAULT_PLAYLIST_ICON);
      setIsShared(false);
    } else if (dialog.mode === 'edit' && target) {
      setName(target.name);
      setIcon(target.icon || DEFAULT_PLAYLIST_ICON);
      setIsShared(target.isShared);
    }
    /* eslint-enable react-hooks/set-state-in-effect */
  }, [dialog, target]);

  const handleConfirm = async () => {
    const trimmed = name.trim();
    if (!trimmed) return;

    if (dialog.mode === 'create') {
      const created = await create(trimmed, icon);
      if (created && dialog.items.length > 0) {
        try {
          const { itemCount } = await api.addPlaylistItems(created.id, dialog.items);
          syncPlaylistItemCount(created.id, itemCount);
        } catch (e) {
          logger.error('PlaylistEditDialogHost', 'プレイリストへの追加に失敗しました', e);
        }
      }
      // 共有は作成 API が受け付けないので、作成後にメタ更新で立てる
      if (created && isShared) void update(created.id, { isShared: true });
    } else if (dialog.mode === 'edit' && target) {
      void update(target.id, { name: trimmed, icon, isShared });
    }
    closePlaylistDialog();
  };

  const handleDelete = () => {
    if (target) void remove(target.id);
    closePlaylistDialog();
  };

  const handleOpenChange = (next: boolean) => {
    if (!next) closePlaylistDialog();
  };

  if (dialog.mode === 'delete') {
    return (
      <UnifiedModal
        open
        onOpenChange={handleOpenChange}
        closeOnBackdropClick={false}
        className='w-full space-y-4 p-6 sm:max-w-md'
      >
        <div role='alertdialog' aria-modal='true'>
          <DialogHeader>
            <DialogTitle>プレイリストを削除</DialogTitle>
          </DialogHeader>
          <p className='py-4 text-sm text-muted-foreground'>
            「{target?.name ?? ''}」を削除します。中に入れた曲の並びは元に戻せません
            （作品そのものは消えません）。
          </p>
          <DialogFooter>
            <Button variant='outline' onClick={() => closePlaylistDialog()}>
              キャンセル
            </Button>
            <Button variant='destructive' onClick={handleDelete}>
              削除
            </Button>
          </DialogFooter>
        </div>
      </UnifiedModal>
    );
  }

  return (
    <UnifiedModal
      open={dialog.mode !== 'closed'}
      onOpenChange={handleOpenChange}
      className='w-full space-y-4 p-6 sm:max-w-sm'
    >
      <DialogHeader>
        <DialogTitle>
          {dialog.mode === 'edit' ? 'プレイリストを編集' : '新しいプレイリスト'}
        </DialogTitle>
      </DialogHeader>
      <ViewIconPicker value={icon} onChange={setIcon} />
      <div className='py-2'>
        <Input
          aria-label='プレイリスト名'
          value={name}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !isImeKeyEvent(e)) void handleConfirm();
          }}
          autoFocus
        />
      </div>
      {duplicateName && (
        <p className='text-xs text-warning'>同じ名前のプレイリストが既にあります</p>
      )}
      <ShareSwitchField
        checked={isShared}
        onCheckedChange={setIsShared}
        description='共有すると他のユーザーも中身を見られます（編集はできません）'
      />
      <DialogFooter>
        <Button variant='outline' onClick={() => closePlaylistDialog()}>
          キャンセル
        </Button>
        <Button onClick={() => void handleConfirm()} disabled={!name.trim()}>
          {dialog.mode === 'edit' ? '保存' : '作成'}
        </Button>
      </DialogFooter>
    </UnifiedModal>
  );
}
