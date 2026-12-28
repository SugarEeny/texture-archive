import { useState } from 'react';

export type HeaderSlideDirection = 'next' | 'prev';

/**
 * ヘッダー中央枠のスライド（HeaderViewSlide）に渡す、ユーザー操作の向きと「操作のたびに増える数」。
 * go(向き, 実際の切り替え) で一緒に更新する。自動の変化（再生開始・終了など）は go を通らないので
 * slideKey が増えず、アニメしない。利用元: AppHeaderCenter / HeaderLocationSlot
 */
export function useHeaderViewSlide() {
  const [state, setState] = useState<{ slideKey: number; direction: HeaderSlideDirection }>({
    slideKey: 0,
    direction: 'next'
  });
  const go = (direction: HeaderSlideDirection, action: () => void) => {
    setState((s) => ({ slideKey: s.slideKey + 1, direction }));
    action();
  };
  return { ...state, go };
}
