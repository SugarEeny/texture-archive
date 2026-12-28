import { ListMusic } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { QueuePanel } from '../queue/QueuePanel';
import type { AudioQueueItem } from '../../utils/audioQueue';

interface Props {
  queue: AudioQueueItem[];
  /** いま再生している位置。このプレイリスト由来でなければ -1 */
  currentIndex: number;
  /** 所有者だけが並べ替え・削除できる（サーバも所有者以外の書き込みを弾く） */
  canEdit: boolean;
  onPlayAt: (index: number) => void;
  onRemove: (index: number) => void;
  onReorder: (from: number, to: number) => void;
  onAddFromContents: () => void;
}

/**
 * プレイリストの中身（トラックの列）。
 *
 * 行は再生キューと同じ `QueuePanel` / `QueueRow` を使う。同じものを2通りの見た目で
 * 描くと「キューに入れた列」と「保存した列」が別物に見えてしまうため。
 * 作品名は常に出す（プレイリストは作品を跨ぐのが常態なので isMixed は固定で true）。
 */
export function PlaylistTrackList({
  queue,
  currentIndex,
  canEdit,
  onPlayAt,
  onRemove,
  onReorder,
  onAddFromContents
}: Props) {
  if (queue.length === 0) {
    // design_system §7.8（アイコン28px + 何が無いか + どうすれば良いか + ボタン1つ）
    return (
      <div className='flex flex-col items-center gap-2 py-16 text-center'>
        <ListMusic className='size-7 text-muted-foreground' strokeWidth={1.5} />
        <p className='text-sm text-muted-foreground'>まだ曲が入っていません</p>
        <p className='text-[11px] text-muted-foreground'>
          作品を右クリックするか、再生キューから保存して追加します
        </p>
        <Button variant='secondary' size='sm' className='mt-2' onClick={onAddFromContents}>
          作品を探す
        </Button>
      </div>
    );
  }

  return (
    <QueuePanel
      queue={queue}
      currentIndex={currentIndex}
      isMixed
      sortable={canEdit}
      onPlayAt={onPlayAt}
      onRemove={onRemove}
      onReorder={onReorder}
      rowTestId='playlist-track-row'
    />
  );
}
