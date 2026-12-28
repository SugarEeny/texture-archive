import { useState, type MouseEvent } from 'react';
import { useLocation } from 'react-router-dom';
import { MiniPlayer } from '../MiniPlayer';
import { useHeaderMiniPlayerSwitch } from '../../hooks/useHeaderMiniPlayerSwitch';
import { useHeaderViewGesture } from '../../hooks/useHeaderViewGesture';
import { useAuth } from '../../contexts/AuthContext';
import { useInboxCountsSnapshot } from '../../hooks/inbox/useInboxCounts';
import { resolveNavLocation } from '../Sidebar/sidebarPages';
import { withInboxBadges } from '../Sidebar/inboxSectionPages';
import { HeaderBreadcrumb } from './HeaderBreadcrumb';
import { HeaderViewSlide } from './HeaderViewSlide';
import { useHeaderViewSlide } from '../../hooks/useHeaderViewSlide';
import { HeaderViewToggleButton } from './HeaderViewToggleButton';

/**
 * SP ヘッダー左の 1 枠。「パンくず ⇄ ミニプレイヤー」を右端のボタンで切り替える（/contents の検索欄と同じ作り）。
 * 現在地を解決できない URL では戻す先が無いので、ミニプレイヤー稼働中ならそれだけを出す（ボタン無し）。
 */
export function HeaderLocationSlot() {
  const { pathname, search } = useLocation();
  const { mode, showMini, toggle } = useHeaderMiniPlayerSwitch();
  const { isAdmin } = useAuth();
  // 中央枠のスワイプ / ホイールでもボタンと同じ toggle（2 択なので両方向とも同じ）
  const { slideKey, direction, go } = useHeaderViewSlide();
  const goNext = () => go('next', toggle);
  const goPrev = () => go('prev', toggle);
  const [gestureEl, setGestureEl] = useState<HTMLElement | null>(null);
  const { consumeSuppressedClick } = useHeaderViewGesture({
    el: gestureEl,
    enabled: mode != null,
    onNext: goNext,
    onPrev: goPrev
  });
  const dropSwipeClick = (e: MouseEvent) => {
    if (!consumeSuppressedClick()) return;
    e.stopPropagation();
    e.preventDefault();
  };
  const baseLocation = resolveNavLocation(pathname, search);
  const withInbox = isAdmin && baseLocation?.section.id === 'inbox';
  const inboxCounts = useInboxCountsSnapshot(withInbox);
  const navLocation =
    baseLocation && withInbox ? withInboxBadges(baseLocation, inboxCounts, pathname) : baseLocation;

  if (!navLocation) {
    return mode != null ? <MiniPlayerOnly /> : null;
  }

  return (
    <div
      ref={setGestureEl}
      onClickCapture={dropSwipeClick}
      className='flex w-full min-w-0 items-center gap-2'
    >
      <HeaderViewSlide slideKey={slideKey} direction={direction}>
        {showMini ? (
          <div className='flex justify-center'>
            <MiniPlayer variant='header' />
          </div>
        ) : (
          <HeaderBreadcrumb location={navLocation} />
        )}
      </HeaderViewSlide>
      <HeaderViewToggleButton
        next={mode != null ? (showMini ? 'location' : 'mini') : null}
        onToggle={goNext}
      />
    </div>
  );
}

function MiniPlayerOnly() {
  return (
    <div className='flex min-w-0 flex-1 justify-center'>
      <MiniPlayer variant='header' />
    </div>
  );
}
