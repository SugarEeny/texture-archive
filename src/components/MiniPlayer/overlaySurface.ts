import { FLOATING_HOVER, FLOATING_TEXT_MUTED } from '../viewer/floatingMenuStyles';

/** 重ねて再生の部品が置かれる面。ビューアーの固定色面（floating）か、アプリの popover 面か */
export type OverlaySurface = 'floating' | 'popover';

/** floating の面では bg-accent が見えないので FLOATING_HOVER に差し替える（QueueTrackRow と同じ扱い） */
export function overlayHover(surface: OverlaySurface): string {
  return surface === 'floating' ? FLOATING_HOVER : '';
}

export function overlayMutedText(surface: OverlaySurface): string {
  return surface === 'floating' ? FLOATING_TEXT_MUTED : 'text-muted-foreground';
}
