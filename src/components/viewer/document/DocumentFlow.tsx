import type { CSSProperties, ReactNode, Ref } from 'react';

export interface DocumentViewport {
  width: number;
  height: number;
}

interface DocumentFlowProps {
  writingMode: 'horizontal' | 'vertical';
  viewport: DocumentViewport;
  /** ページ間ギャップ（px）。ページ格子 = extent + gap */
  gap: number;
  /** 表示中のローカルページ（このフローが持つチャンク内の 0 始まり） */
  page: number;
  flowRef?: Ref<HTMLDivElement>;
  children: ReactNode;
}

/**
 * 連続フローを CSS multicol で viewport 単位の column に分割し、指定ページ 1 枚分を
 * transform で選んで overflow-hidden でクリップする**静止ページ**の表示コンテナ。
 * 横書き: column が右方向へ伸びる → translateX で page を選ぶ。
 * 縦書き(vertical-rl): カラムは上下に積まれる → translateY で page を選ぶ。
 *
 * スワイプの横スライド（隣ページを端から入れる演出）は上位の DocumentPageTrack が、
 * 本コンポーネントを prev/current/next の3スロットに並べて translateX で行う。
 * したがって本体はドラッグ量やアニメーションを持たない。
 */
export function DocumentFlow({ writingMode, viewport, gap, page, flowRef, children }: DocumentFlowProps) {
  const style: CSSProperties =
    writingMode === 'horizontal'
      ? {
          columnWidth: viewport.width,
          columnGap: gap,
          columnFill: 'auto',
          height: viewport.height,
          transform: `translateX(${-page * (viewport.width + gap)}px)`
        }
      : {
          writingMode: 'vertical-rl',
          columnWidth: viewport.height,
          columnGap: gap,
          columnFill: 'auto',
          width: viewport.width,
          transform: `translateY(${-page * (viewport.height + gap)}px)`
        };

  return (
    <div className='overflow-hidden' style={{ width: viewport.width, height: viewport.height }}>
      <div ref={flowRef} data-document-flow style={style}>
        {children}
      </div>
    </div>
  );
}
