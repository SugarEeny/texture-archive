export const TAP_SIDE_RATIO = 1 / 6;

export type TapZone = 'left' | 'center' | 'right';
export type TapZoneVertical = 'top' | 'center' | 'bottom';

export function computeTapZone(x: number, width: number): TapZone {
  if (x < width * TAP_SIDE_RATIO) return 'left';
  if (x >= width * (1 - TAP_SIDE_RATIO)) return 'right';
  return 'center';
}

export function computeTapZoneVertical(y: number, height: number): TapZoneVertical {
  if (y < height * TAP_SIDE_RATIO) return 'top';
  if (y >= height * (1 - TAP_SIDE_RATIO)) return 'bottom';
  return 'center';
}
