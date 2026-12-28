import type { CSSProperties, ReactNode } from 'react';
import {
  FLOATING_SURFACE,
  FLOATING_COMPACT_WIDTH,
  FLOATING_COMPACT_EDGE_GAP
} from './floatingMenuStyles';

interface Props {
  visible: boolean;
  children: ReactNode;
  /**
   * compact=true: スマホ横画面用。箱を左右対称に safe-area の外へインセットし、
   * ノッチに被らないよう幅を動的計算。上余白を詰めて視覚バランスを調整。
   */
  compact?: boolean;
  /** カードの上に同じ幅で差し込む要素（フィルムストリップ等）。下に mb-2 の間隔を空ける */
  above?: ReactNode;
}

// compact 内側: 上を詰めてシーク下余白と揃える / L-R は箱がノッチ外に出るのでプレーン値
const COMPACT_INNER: CSSProperties = {
  paddingTop: '0.25rem',
  paddingBottom: '0.75rem',
  paddingLeft: '0.75rem',
  paddingRight: '0.75rem'
};

// 通常: 左右は safe-area を max() で確保（CSS 回転時は --viewer-safe-* がリマップされる）
const NORMAL_INNER: CSSProperties = {
  paddingTop: '0.75rem',
  paddingBottom: '0.75rem',
  paddingLeft: 'max(1rem, var(--viewer-safe-left))',
  paddingRight: 'max(1rem, var(--viewer-safe-right))'
};

/** 画像/動画ビューアー共通の下部フローティングパネル外枠。 */
export function ViewerFloatingPanel({ visible, children, compact = false, above }: Props) {
  const vis = visible
    ? 'opacity-100 translate-y-0 backdrop-blur-[24px] pointer-events-auto'
    : 'opacity-0 translate-y-4 backdrop-blur-0 pointer-events-none';

  const bottomCls = compact
    ? ''
    : 'bottom-[calc(2rem+var(--viewer-safe-bottom))] w-[calc(100%-2rem)]';

  return (
    <div
      className={`fixed left-1/2 -translate-x-1/2 max-w-4xl z-[70] rounded-xl transition-all duration-200 ${bottomCls} ${vis}`}
      style={
        compact ? { width: FLOATING_COMPACT_WIDTH, bottom: FLOATING_COMPACT_EDGE_GAP } : undefined
      }
    >
      {above && <div className='mb-2'>{above}</div>}
      <div
        // @container: 中のチップはパネル自身の幅（ビューポートではなく）で文字を畳む
        className={`${FLOATING_SURFACE} @container rounded-xl shadow-overlay flex flex-col gap-3`}
        style={compact ? COMPACT_INNER : NORMAL_INNER}
      >
        {children}
      </div>
    </div>
  );
}
