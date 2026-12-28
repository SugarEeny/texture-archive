/**
 * メディア要素の「原本の時刻」を読み書きする入口。
 *
 * MSE の継ぎ目なしループの間は video.currentTime が周回ごとに伸び続けるため、原本の時刻を
 * 必要とする箇所（再生位置の保存・しおり・区間リピート・コマ送り等）は要素の currentTime を
 * 直接読まず、ここを通す。登録が無ければ currentTime をそのまま読み書きする素通しなので、
 * <audio> や通常の <video> の挙動は何も変わらない。
 */

/** 原本の時刻で読み書きする時計 */
export type MediaClock = {
  read(el: HTMLMediaElement): number;
  seek(el: HTMLMediaElement, t: number): void;
};

let clocks = new WeakMap<HTMLMediaElement, MediaClock>();

export function readMediaTime(el: HTMLMediaElement): number {
  const clock = clocks.get(el);
  return clock ? clock.read(el) : el.currentTime;
}

export function seekMediaTime(el: HTMLMediaElement, t: number): void {
  const clock = clocks.get(el);
  if (clock) clock.seek(el, t);
  else el.currentTime = t;
}

/** clock を登録する。null で解除（素通しに戻る） */
export function setMediaClock(el: HTMLMediaElement, clock: MediaClock | null): void {
  if (clock) clocks.set(el, clock);
  else clocks.delete(el);
}

export function resetMediaClockForTest(): void {
  clocks = new WeakMap();
}
