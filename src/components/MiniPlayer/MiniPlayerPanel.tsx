import { useContext, useMemo } from 'react';
import { AudioQueueContext } from '../../contexts/PersistentAudioContext';
import { useOverlayStateOptional } from '../../contexts/OverlayPlaybackContext';
import { TabChip } from '../common/TabChip';
import { QueueList } from './QueueList';
import { OverlayLayerList } from './OverlayLayerList';
import { OverlayBulkActions } from './OverlayBulkActions';
import { isMixedQueue } from '../../utils/audioQueue';

export type MiniPlayerTab = 'queue' | 'overlay';

interface Props {
  /** floating = ビューアー内の浮遊パネル（固定色の面。層が無いうちはタブを出さずキューだけ） */
  variant: 'floating' | 'header';
  tab: MiniPlayerTab;
  onTabChange: (tab: MiniPlayerTab) => void;
  compact?: boolean;
  mode: 'audio' | 'video';
  onOpenViewer: () => void;
}

/**
 * ミニプレイヤーのポップオーバー / SP 下シートの中身。
 * 上部のタブ「キュー」「重ねている再生」で切り替える。キューが空なら重ねタブだけ。
 */
export function MiniPlayerPanel({ variant, tab, onTabChange, compact, mode, onOpenViewer }: Props) {
  const q = useContext(AudioQueueContext);
  const overlay = useOverlayStateOptional();
  const queue = useMemo(() => q?.queue ?? [], [q]);
  const isMixed = useMemo(() => isMixedQueue(queue), [queue]);
  const layerCount = overlay?.layers.length ?? 0;
  const hasQueue = queue.length > 0;
  const active: MiniPlayerTab = hasQueue ? tab : 'overlay';
  const surface = variant === 'floating' ? 'floating' : 'popover';
  // 詰めた表示（スマホ横画面の浮遊パネル）では一括操作をタブの並びの右端へ置く
  const bulkInTabs = compact === true && active === 'overlay' && layerCount > 0;

  const queueList = q && (
    <QueueList
      surface={surface}
      queue={queue}
      currentIndex={q.currentIndex}
      isMixed={isMixed}
      compact={compact}
      mode={mode}
      onPlayAt={q.playAt}
      onRemove={q.removeAt}
      onOpenViewer={onOpenViewer}
    />
  );
  // 浮遊パネルは層が無いうちは従来どおりキューだけ（詰めた一覧の高さを食わない）
  if (variant === 'floating' && layerCount === 0 && hasQueue) return queueList;

  return (
    <div>
      <div role='tablist' className='flex items-center gap-1 px-1 pt-1'>
        {hasQueue && (
          <TabChip
            label='キュー'
            count={queue.length}
            active={active === 'queue'}
            onSelect={() => onTabChange('queue')}
          />
        )}
        <TabChip
          label='重ねている再生'
          count={layerCount > 0 ? layerCount : undefined}
          active={active === 'overlay'}
          onSelect={() => onTabChange('overlay')}
        />
        {bulkInTabs && (
          <div className='ml-auto'>
            <OverlayBulkActions surface={surface} size='size-7' />
          </div>
        )}
      </div>
      {active === 'queue' && queueList ? (
        queueList
      ) : (
        <OverlayLayerList surface={surface} compact={compact} />
      )}
    </div>
  );
}
