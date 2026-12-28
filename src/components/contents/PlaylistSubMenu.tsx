import { ListMusic, Plus } from 'lucide-react';
import {
  ContextMenuSub,
  ContextMenuSubContent,
  ContextMenuSubTrigger,
  ContextMenuItem,
  ContextMenuSeparator
} from '../ui/context-menu';
import { usePlaylists } from '../../hooks/usePlaylists';
import { openCreatePlaylistDialog } from '../../utils/playlistDialogStore';
import { syncPlaylistItemCount } from '../../utils/playlistsStore';
import { api } from '../../services/api';
import { logger } from '../../utils/logger';
import { ignoreContextMenuOpeningRelease } from './contentCardMenuActions';
import type { PlaylistItemInput } from '../../types/playlist';

interface Props {
  /** 入れるトラック。作品全体なら全ファイル、トラック指定なら1件 */
  items: PlaylistItemInput[];
  /**
   * ダイアログを開く直前に呼ぶ。メニューの outside shield を解放しないと、
   * 閉じた時に body の pointer-events が 'none' へ「復元」され全クリック不能になる
   * （docs/patterns.md「メニュー→モーダルの shield 解放」）
   */
  onBeforeOpenDialog?: () => void;
}

/**
 * 右クリックメニューの「プレイリスト」サブメニュー。
 *
 * **チェック状態は出さず「追加」だけ**にする。マイリストは「入っている / いない」の
 * トグルだが、プレイリストは**選曲の列**で同じ曲を何度でも入れ直すものなので、
 * 在／不在のトグルとは意味が違う。所属を出すには (contentId, fileIndex) 複合の
 * membership を別途取る必要もある。
 *
 * **他ユーザーの共有プレイリストは出さない** — 閲覧専用で項目を足せないため
 * （サーバーも所有者以外の items 書き込みを 403/404 で弾く）。
 */
export function PlaylistSubMenu({ items, onBeforeOpenDialog }: Props) {
  const { ownPlaylists } = usePlaylists();

  const handleAdd = async (id: number, name: string) => {
    try {
      const { itemCount } = await api.addPlaylistItems(id, items);
      syncPlaylistItemCount(id, itemCount);
    } catch (e) {
      logger.error('PlaylistSubMenu', `プレイリスト「${name}」への追加に失敗しました`, e);
    }
  };

  const handleCreate = () => {
    onBeforeOpenDialog?.();
    openCreatePlaylistDialog(items);
  };

  return (
    <ContextMenuSub>
      <ContextMenuSubTrigger className='cursor-pointer gap-2'>
        <ListMusic size={14} />
        プレイリスト
      </ContextMenuSubTrigger>
      <ContextMenuSubContent className='pointer-events-auto'>
        {ownPlaylists.map((playlist) => (
          <ContextMenuItem
            key={playlist.id}
            className='cursor-pointer'
            onClick={() => void handleAdd(playlist.id, playlist.name)}
            onPointerUp={ignoreContextMenuOpeningRelease}
          >
            {playlist.name}
          </ContextMenuItem>
        ))}
        {ownPlaylists.length > 0 && <ContextMenuSeparator />}
        <ContextMenuItem
          className='cursor-pointer gap-2'
          onClick={handleCreate}
          onPointerUp={ignoreContextMenuOpeningRelease}
        >
          <Plus size={14} />
          新しいプレイリストを作成…
        </ContextMenuItem>
      </ContextMenuSubContent>
    </ContextMenuSub>
  );
}
