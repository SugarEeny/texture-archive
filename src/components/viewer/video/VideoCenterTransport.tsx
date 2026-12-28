import type { VideoTrackNav } from '../../../hooks/viewer/useVideoTrackNav';
import { PlayGlyph, PauseGlyph, SkipStartGlyph, SkipEndGlyph } from './VideoCenterGlyphs';

interface Props {
  visible: boolean;
  playing: boolean;
  onToggle: () => void;
  nav: VideoTrackNav;
}

const BTN = 'flex items-center justify-center';

/** 動画ビューアー中央のトランスポート。頭出し/前へ・再生/一時停止・末尾/次へを横並びで表示する。 */
export function VideoCenterTransport({ visible, playing, onToggle, nav }: Props) {
  const vis = visible
    ? 'opacity-100 scale-100 pointer-events-auto'
    : 'opacity-0 scale-90 pointer-events-none';
  const playLabel = playing ? '一時停止' : '再生';
  return (
    <div className='pointer-events-none absolute inset-0 z-[65] flex items-center justify-center'>
      <div className={`flex items-center gap-12 transition-all duration-200 ${vis}`}>
        <button
          type='button'
          title={nav.prevLabel}
          aria-label={nav.prevLabel}
          onClick={nav.onPrev}
          className={BTN}
        >
          <SkipStartGlyph />
        </button>
        <button
          type='button'
          title={playLabel}
          aria-label={playLabel}
          onClick={onToggle}
          className={BTN}
        >
          {playing ? <PauseGlyph /> : <PlayGlyph />}
        </button>
        <button
          type='button'
          title={nav.nextLabel}
          aria-label={nav.nextLabel}
          onClick={nav.onNext}
          disabled={nav.nextDisabled}
          className={`${BTN} disabled:opacity-30`}
        >
          <SkipEndGlyph />
        </button>
      </div>
    </div>
  );
}
