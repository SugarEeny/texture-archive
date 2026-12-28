import type { CSSProperties, ReactNode, Ref } from 'react';
import type { DocumentViewport } from './DocumentFlow';

interface DocumentScrollFlowProps {
  writingMode: 'horizontal' | 'vertical';
  viewport: DocumentViewport;
  /** 文書の先頭/末尾にだけ入れるスクロール軸方向の余白（px）。中間スクロールでは流れて消える */
  pageMargin: number;
  scrollRef?: Ref<HTMLDivElement>;
  children: ReactNode;
}

/**
 * 連続スクロールモードの本文コンテナ。
 * 横書きは縦スクロール / 縦書き(vertical-rl)は横スクロール（右から左へ読み進む）。
 *
 * writing-mode は**このコンテナ自身**に置く。そうするとスクロール原点が右端に固定され、
 * チャンクを末尾へ継ぎ足しても既存の表示位置が動かない（LTR コンテナの中に vertical-rl の
 * 子を置く構成では、継ぎ足すたびにコンテンツ先頭が移動して破綻する）。
 *
 * **箱はスクロール軸方向をコンテナ全幅、交差軸を viewport（枠）にする**。
 * - 縦書き（横スクロール）: 幅 100%（左右端まで）× 高さ viewport.height（上下の枠）。
 * - 横書き（縦スクロール）: 幅 viewport.width（左右の枠）× 高さ 100%（上下の境界線 border まで）。
 * viewport（＝コンテナ − pageMargin×2）だとスクロール軸の端に空の余白帯ができ本文が見切れるため、
 * スクロール軸だけ全幅にして端まで届かせる（ページ送りの Task 5 と同じ意図）。
 *
 * **`paddingBlock: pageMargin`** で文書の先頭/末尾にだけ余白を入れる（画面端/境界線にコンテンツが
 * ぴったり付く違和感を防ぐ）。paddingBlock は要素自身の writing-mode に従い、横書き=上下 /
 * 縦書き=右左＝どちらも「スクロール軸の先頭/末尾」になる。中間スクロールでは padding が流れて消え、
 * 本文は端まで届く。先頭余白は useDocumentScroll が offset 0 の復元を pos 0 にスナップして見せ、
 * 末尾余白はスクロール範囲（scrollExtent）に含まれ末尾まで送れば自然に見える。
 * 全幅化に伴い可視読書サイズは size.w/size.h になるため、ページ数推定の viewportExtent 側も
 * useDocumentScroll で containerWidth/containerHeight に合わせている
 * （padding は border 基準の読書位置計測を狂わせない: 中間位置は border 基準のままで正しい）。
 */
export function DocumentScrollFlow({
  writingMode,
  viewport,
  pageMargin,
  scrollRef,
  children
}: DocumentScrollFlowProps) {
  const isVertical = writingMode === 'vertical';
  const axis: CSSProperties = !isVertical
    ? { overflowY: 'auto', overflowX: 'hidden' }
    : { writingMode: 'vertical-rl', overflowX: 'auto', overflowY: 'hidden' };

  return (
    <div
      ref={scrollRef}
      data-testid='document-scroll'
      // スクロールバーは読書面のノイズになるため隠す（操作はスワイプ / ホイール / キー）
      className='[&::-webkit-scrollbar]:hidden'
      style={{
        ...axis,
        // スクロール軸は全幅（端まで）／交差軸は本文領域（枠）
        width: isVertical ? '100%' : viewport.width,
        height: isVertical ? viewport.height : '100%',
        // 文書の先頭/末尾だけの余白（スクロール軸方向。中間では流れて消える）
        paddingBlock: pageMargin,
        // 前方向へのチャンク継ぎ足しはこちらで位置補正する。ブラウザのスクロール
        // アンカリングを残すと二重補正になり、読んでいる位置が飛ぶ
        overflowAnchor: 'none',
        overscrollBehavior: 'contain',
        scrollbarWidth: 'none'
      }}
    >
      {children}
    </div>
  );
}
