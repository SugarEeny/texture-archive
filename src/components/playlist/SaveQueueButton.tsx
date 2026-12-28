import { useContext, useState } from 'react';
import { ListPlus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator
} from '@/components/ui/dropdown-menu';
import { AudioQueueContext } from '../../contexts/PersistentAudioContext';
import { usePlaylists } from '../../hooks/usePlaylists';
import { toPlaylistItems } from '../../utils/playQueueBuild';
import { openCreatePlaylistDialog } from '../../utils/playlistDialogStore';
import { syncPlaylistItemCount } from '../../utils/playlistsStore';
import { api } from '../../services/api';
import { logger } from '../../utils/logger';

/**
 * 今のキューをプレイリストとして保存する。
 *
 * **スナップショット（一方向コピー）**。保存後にキューを編集してもプレイリストは
 * 変わらない — キューは clearQueue で気軽に壊す場所なので、双方向に束縛すると
 * 再生中の操作でプレイリストが永久に消える。
 *
 * 上書き先の候補は**自分が所有するものだけ**（他人の共有プレイリストは編集できず、
 * サーバも 403/404 で弾く）。
 *
 * キュー Context は Provider 外でも throw しない形で読む（useAudioQueue ではなく
 * useContext を直接使う）。テストで Provider を包まずに描かれるため。
 */
export function SaveQueueButton() {
  const ctx = useContext(AudioQueueContext);
  const { ownPlaylists } = usePlaylists();
  const [busy, setBusy] = useState(false);

  const queue = ctx?.queue ?? [];
  if (queue.length === 0) return null;

  const items = () => toPlaylistItems(queue);

  const handleOverwrite = async (id: number, name: string) => {
    setBusy(true);
    try {
      const { itemCount } = await api.replacePlaylistItems(id, items());
      syncPlaylistItemCount(id, itemCount);
    } catch (e) {
      logger.error('SaveQueueButton', `プレイリスト「${name}」への保存に失敗しました`, e);
    } finally {
      setBusy(false);
    }
  };

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant='ghost'
          size='sm'
          className='gap-1.5 text-muted-foreground'
          aria-label='プレイリストとして保存'
          disabled={busy}
        >
          <ListPlus className='size-4' />
          保存
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align='end'>
        <DropdownMenuItem onSelect={() => openCreatePlaylistDialog(items())}>
          新しいプレイリストとして保存
        </DropdownMenuItem>
        {ownPlaylists.length > 0 && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuLabel className='text-xs text-muted-foreground'>
              既存に上書き
            </DropdownMenuLabel>
            {ownPlaylists.map((p) => (
              <DropdownMenuItem
                key={p.id}
                onSelect={() => void handleOverwrite(p.id, p.name)}
                className='gap-2'
              >
                <span className='min-w-0 flex-1 truncate'>{p.name}</span>
                <span className='shrink-0 text-xs text-muted-foreground'>{p.itemCount}</span>
              </DropdownMenuItem>
            ))}
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
