import { Layers } from 'lucide-react';
import { useOverlayStateOptional } from '../../contexts/OverlayPlaybackContext';
import { CountBadge } from '../common/CountBadge';

/** QueuePopover が「外側クリック」から除外する目印（バッジを押して閉じてすぐ開き直るちらつきを防ぐ） */
export const OVERLAY_BADGE_ATTR = 'data-overlay-badge';

interface Props {
  onOpen: (tab: 'overlay') => void;
}

/**
 * ミニプレイヤーの「再生を終了」の右に置く、重ねている再生の件数バッジ。
 * 層が 0 本（または Provider 外）なら何も描かない。押すと重ねタブでパネルを開く。
 */
export function OverlayBadge({ onOpen }: Props) {
  const o = useOverlayStateOptional();
  const count = o?.layers.length ?? 0;
  if (count === 0) return null;
  return (
    <button
      type='button'
      {...{ [OVERLAY_BADGE_ATTR]: '' }}
      aria-label='重ねている再生を開く'
      title='重ねている再生を開く'
      className='ml-1 flex h-8 shrink-0 items-center gap-1 rounded-full bg-primary-soft px-2 text-primary'
      onClick={() => onOpen('overlay')}
    >
      <Layers className='size-4' />
      <CountBadge count={count} active />
    </button>
  );
}
