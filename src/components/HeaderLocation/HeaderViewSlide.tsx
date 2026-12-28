/**
 * 責務: ヘッダー中央枠の中身を、ユーザー操作で切り替えた時だけ滑り込ませる。SP は横（axis='x'）、
 *       PC は縦（axis='y'。ホイールと同じ向きで、次は下から・前は上から）。
 *       出ていく側は描かない（新しい表示だけが fade + slide で入る。二重描画しない）。
 * 利用元: AppHeaderCenter / HeaderLocationSlot（中身のラッパ。切り替えボタンはラッパの外）
 * 依存: tw-animate-css（animate-in / fade-in / slide-in-from-*。SearchSuggestionOverlay と同じ系統）
 * 注意:
 *   - slideKey を key にして作り直す。ユーザー操作のたびに増やし、再生開始・終了などの自動の変化では
 *     増やさない（中身だけ差し替わりアニメしない）。slideKey=0（最初の描画）もアニメしない。
 *   - はみ出しは**滑り込んでいる間だけ**動かす軸の向きに overflow-*-clip で切り、自分の animationend で外す（子のアニメの
 *     終了は拾わない）。常に切ると検索欄のフォーカスリングの左右が欠ける。overflow-clip-margin で逃がす手は
 *     iOS Safari が未対応で、実機で左端が欠けた（docs/lessons.md）。
 *   - prefers-reduced-motion では motion-reduce:animate-none で止める。
 */
import { useState, type AnimationEvent, type ReactNode } from 'react';
import type { HeaderSlideDirection } from '../../hooks/useHeaderViewSlide';

type SlideAxis = 'x' | 'y';

interface Props {
  slideKey: number;
  /** x: next = 右から / prev = 左から。y: next = 下から / prev = 上から */
  direction: HeaderSlideDirection;
  /** 動かす軸。省略時は横 */
  axis?: SlideAxis;
  children: ReactNode;
}

const BASE = 'animate-in fade-in duration-200 motion-reduce:animate-none';

/** 滑り込みの間だけ付けるクラス（はみ出しを切る軸 + 入ってくる向き）。縦はヘッダーの部品が低いので量を半分に */
const ENTER: Record<SlideAxis, Record<HeaderSlideDirection, string>> = {
  x: {
    next: `overflow-x-clip slide-in-from-right-4 ${BASE}`,
    prev: `overflow-x-clip slide-in-from-left-4 ${BASE}`
  },
  y: {
    next: `overflow-y-clip slide-in-from-bottom-2 ${BASE}`,
    prev: `overflow-y-clip slide-in-from-top-2 ${BASE}`
  }
};

export function HeaderViewSlide({ slideKey, ...rest }: Props) {
  return <SlidePane key={slideKey} animate={slideKey > 0} {...rest} />;
}

/** key で作り直されるたびに、滑り込み中かどうかを初期化する 1 枚 */
function SlidePane({
  animate,
  direction,
  axis = 'x',
  children
}: Omit<Props, 'slideKey'> & { animate: boolean }) {
  const [sliding, setSliding] = useState(animate);
  const onAnimationEnd = (e: AnimationEvent<HTMLDivElement>) => {
    if (e.target === e.currentTarget) setSliding(false);
  };
  const enter = sliding ? ENTER[axis][direction] : '';
  return (
    <div
      data-header-slide=''
      onAnimationEnd={onAnimationEnd}
      className={`min-w-0 flex-1 ${enter}`.trim()}
    >
      {children}
    </div>
  );
}
