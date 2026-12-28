/**
 * 責務: 引っ張って更新（pull-to-refresh）の純粋計算（ずれ量・段階・開始してよいか）。
 * 利用元: usePullToRefresh
 * 依存: なし
 * 注意: しきい値は「表示上のずれ量」（抵抗をかけた後）で数える。除外セレクタは tabSwipe.ts の
 *       ものと同形だが、あちらの振る舞いを変えないため別に持つ（data 属性だけ別名）。
 */

/** 離して更新に入る表示上のずれ量 */
export const PULL_REFRESH_THRESHOLD_PX = 72;
/** 更新中に止めておく位置 */
export const PULL_REFRESH_HOLD_PX = 56;
/** 指の移動量に対するずれ量の比 */
export const PULL_REFRESH_RESISTANCE = 0.5;
const PULL_REFRESH_MAX_PX = 120;

export type PullPhase = 'idle' | 'pulling' | 'armed' | 'refreshing' | 'blocked';

/** 指が動いた量に抵抗をかけたずれ量。0 以下は 0、上限で頭打ち */
export function pullOffset(dy: number): number {
  if (dy <= 0) return 0;
  return Math.min(dy * PULL_REFRESH_RESISTANCE, PULL_REFRESH_MAX_PX);
}

export function resolvePullPhase(offset: number): 'idle' | 'pulling' | 'armed' {
  if (offset <= 0) return 'idle';
  return offset >= PULL_REFRESH_THRESHOLD_PX ? 'armed' : 'pulling';
}

const EXCLUDED_SELECTOR =
  'input, textarea, select, [contenteditable]:not([contenteditable="false"]), [role="slider"], [data-no-pull-refresh]';

/** 触り始めが引っ張りの対象か（先頭にいて、入力部品の上でない） */
export function canStartPull(target: EventTarget | null, root: HTMLElement): boolean {
  if (root.scrollTop > 0) return false;
  if (!(target instanceof Element)) return true;
  if (target.closest(EXCLUDED_SELECTOR)) return false;
  for (let node: Element | null = target; node; node = node.parentElement) {
    if (node.scrollTop > 0) return false;
    if (node === root) break;
  }
  return true;
}
