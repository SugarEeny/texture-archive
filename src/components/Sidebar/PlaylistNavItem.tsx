import { createElement } from 'react';
import { Globe } from 'lucide-react';
import { DropdownMenuItem, DropdownMenuSeparator } from '@/components/ui/dropdown-menu';
import { getViewIcon } from '../../utils/viewIcons';
import { updatePlaylist } from '../../utils/playlistsStore';
import { ManagedNavRow } from './ManagedNavRow';
import type { PlaylistDto } from '../../types/playlist';

interface Props {
  playlist: PlaylistDto;
  active: boolean;
  onClick: () => void;
  /** 親が編集ダイアログを開く（モーダルはメニューの JSX 内に置けないため） */
  onRename: () => void;
  /** 親が削除確認を開く */
  onDelete: () => void;
}

/**
 * サイドバーのプレイリスト 1 行（骨組みは ManagedNavRow）。
 * DashboardNavItem と同じ権限モデル（共有できるが編集は所有者のみ）。
 *
 * `…` を出すのは **自分のものだけ**（他ユーザーの共有プレイリストは閲覧専用で、
 * サーバーも 403/404 で弾く）。他人のものには所有者名を控えめに添える。
 *
 * 共有トグルだけは親を経由せずストアを直接叩く: 楽観更新と巻き戻しは
 * playlistsStore が持っているので、親に配線しても素通しになるだけ。
 *
 * **共有中の印（Globe）は自分の行にだけ出す**。他人の行はそもそも共有されているから
 * 見えているので印が情報にならず、所有者名のほうが役に立つ。
 */
export function PlaylistNavItem({ playlist, active, onClick, onRename, onDelete }: Props) {
  const handleToggleShared = () => {
    void updatePlaylist(playlist.id, { isShared: !playlist.isShared });
  };

  return (
    <ManagedNavRow
      testId='playlist-nav-item'
      name={playlist.name}
      icon={createElement(getViewIcon(playlist.icon), { size: 16 })}
      active={active}
      onOpen={onClick}
      trailing={
        <>
          {playlist.isOwner && playlist.isShared && (
            <span
              role='img'
              aria-label='共有中'
              title='共有中'
              className='shrink-0 text-muted-foreground/70'
            >
              <Globe size={12} />
            </span>
          )}
          {!playlist.isOwner && (
            <span className='shrink-0 text-xs text-muted-foreground/70'>{playlist.ownerName}</span>
          )}
        </>
      }
      menu={
        playlist.isOwner ? (
          <>
            <DropdownMenuItem onSelect={onRename}>名前を変更</DropdownMenuItem>
            <DropdownMenuItem onSelect={handleToggleShared}>
              {playlist.isShared ? '共有をやめる' : '共有する'}
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem variant='destructive' onSelect={onDelete}>
              削除
            </DropdownMenuItem>
          </>
        ) : undefined
      }
    />
  );
}
