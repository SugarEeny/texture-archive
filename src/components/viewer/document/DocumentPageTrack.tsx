import type { CSSProperties, ReactNode } from 'react';
import type { DocBlock } from '../../../utils/document/documentModel';
import { DocumentBlocks } from './DocumentBlocks';
import { DocumentFlow, type DocumentViewport } from './DocumentFlow';
import { DocumentSpread } from './DocumentSpread';

/** 1ページ分（隣接チャンクをまたぐ場合は別チャンクの blocks になる） */
export interface TrackPage {
  blocks: DocBlock[];
  page: number;
}

/** 1スロットに描く内容。見開きのとき second に2ページ目が入る（文書末尾では null） */
export interface TrackSlot extends TrackPage {
  second?: TrackPage | null;
}

interface DocumentPageTrackProps {
  writingMode: 'horizontal' | 'vertical';
  /** **フロー1枚分**の領域。見開きでは半幅が渡ってくる（オーケストレータが算出） */
  viewport: DocumentViewport;
  /** 見開きの描画パラメータ。null / 省略なら単ページ（文書末尾で second が無くても幅は保つ） */
  spread?: { gutter: number; divider: boolean } | null;
  /** ページ間ギャップ（px）。スロット間隔 = 100% + gap */
  gap: number;
  showRuby: boolean;
  imageUrls: ReadonlyMap<string, string>;
  imageMaxBlockSize?: number;
  /** 1ページ（カラム1枚）の block 方向サイズ（px）。フルページ見出し（大見出し）が占有する */
  pageBlockSize?: number;
  /** 現在ページ（中央スロット。offset 空間に参加する唯一のスロット） */
  center: TrackSlot;
  /** 前ページ（無ければ null = 文書先頭でラバーバンド） */
  prev: TrackSlot | null;
  /** 次ページ（無ければ null = 文書末尾でラバーバンド） */
  next: TrackSlot | null;
  /**
   * トラック内側（data-track-inner）を useDocumentSwipe.attachTrackInner へ渡す callback ref。
   * ドラッグ量の transform はフックが直接書くため、style prop には transform / transition を持たせない
   */
  trackInnerRef?: (el: HTMLDivElement | null) => void;
  /** center スロットの multicol を計測用に転送する callback ref */
  flowRef?: (el: HTMLDivElement | null) => void;
}

/**
 * ページ送りの「横スライドめくり」トラック（漫画 ViewerSlideTrack の文章版・簡略）。両モード共通。
 *
 * center / prev / next の3スロットを横に並べ、トラック内側（data-track-inner）を translateX で
 * スライドさせる。ドラッグ量は useDocumentSwipe が trackInnerRef 経由で **DOM へ直接** 書く
 * （pointermove 毎の再レンダー排除）。style prop に transform / transition を持たせないことで、
 * 再レンダーが直接書かれた transform を消さない（clobber しない）構成にしている。
 * 各スロットは該当ページを静止描画した DocumentFlow（横=translateX / 縦=translateY で 1 ページ選択・クリップ）。
 * prev/next は隣接チャンクのページも指せるため、チャンク境界をまたいでも隣ページが端からスライドして入る。
 *
 * スロットの左右は書字方向で決まる（漫画 LTR/RTL と同じめくり方向）:
 * - 横書き(LTR): 次ページ=右スロット / 前ページ=左スロット
 * - 縦書き(RTL): 次ページ=左スロット / 前ページ=右スロット
 *
 * **クリップ・スロットともコンテナ全幅**（`absolute inset-0`）にし、その中に viewport 幅の本文を
 * 中央寄せする。pageMargin ぶんの左右余白は各ページ内の背景になる。スロット間隔＝コンテナ幅（±100%）。
 * これで静止時は中央ページのみ表示（左右は空余白）＝現状の見た目、スライド中は全幅ページが画面端まで
 * 滑り込み、左右の余白部分も隣/現ページで描かれ**見切れない**。commitDistance も extent=コンテナ幅に一致。
 *
 * 見開き（spread）では各スロットが DocumentFlow 2枚（DocumentSpread）になる。
 *
 * 注意:
 * - **prev/next スロットは非インタラクティブ**（DocumentBlocks interactive=false で data-doc-offset を出さない）。
 *   複製が offset を持つと domOffsets.resolveDomAnchor のコンテナ全体二分探索が壊れる。
 * - ただし**見開きの center は左右ページとも interactive**（どちらのページでも選択・ハイライトが要る）。
 *   同一チャンクの見開きは2枚のフローが同じ offset を出すため、resolveDomAnchor を使う
 *   useDocumentHighlights はフロー単位にスコープすること（globalOffsetOf は closest() 方式なので複製に耐える）。
 * - スロットは固定ロール（JSX 位置）で描くため、同一チャンク内のページ送りでは page prop（transform）だけ
 *   変化し remount しない。blocks は memo 済み安定参照を渡すこと。
 */
export function DocumentPageTrack({
  writingMode,
  viewport,
  spread,
  gap,
  showRuby,
  imageUrls,
  imageMaxBlockSize,
  pageBlockSize,
  center,
  prev,
  next,
  trackInnerRef,
  flowRef
}: DocumentPageTrackProps) {
  // スロット間隔＝コンテナ幅（100%）。gutter は隣り合うページの向かい合う余白（2×pageMargin）が担う
  const isRtl = writingMode === 'vertical';
  const nextSide = isRtl ? '-100%' : '100%';
  const prevSide = isRtl ? '100%' : '-100%';

  const renderFlow = (
    page: TrackPage,
    interactive: boolean,
    ref?: (el: HTMLDivElement | null) => void
  ): ReactNode => (
    <DocumentFlow
      writingMode={writingMode}
      viewport={viewport}
      gap={gap}
      page={page.page}
      flowRef={ref}
    >
      <DocumentBlocks
        blocks={page.blocks}
        showRuby={showRuby}
        imageUrls={imageUrls}
        imageMaxBlockSize={imageMaxBlockSize}
        pageBlockSize={pageBlockSize}
        interactive={interactive}
      />
    </DocumentFlow>
  );

  const slot = (
    role: 'prev' | 'center' | 'next',
    ref: TrackSlot | null,
    slotStyle?: CSSProperties
  ) => {
    if (!ref) return null;
    const interactive = role === 'center';
    // 計測は center の1ページ目のフローだけ（見開きでも 1フロー = 1ページ格子）
    const measureRef = interactive ? flowRef : undefined;
    return (
      <div
        data-slot={role}
        // コンテナ全幅のスロット内に本文（単ページ=viewport幅 / 見開き=2枚+ノド）を中央寄せする。
        // prev/next は装飾用の複製。選択・タップ・offset 空間に参加させない
        className={`absolute inset-0 flex items-center justify-center${interactive ? '' : ' pointer-events-none select-none'}`}
        style={slotStyle}
        aria-hidden={interactive ? undefined : true}
      >
        {spread ? (
          <DocumentSpread
            writingMode={writingMode}
            flowWidth={viewport.width}
            gutter={spread.gutter}
            divider={spread.divider}
            primary={renderFlow(ref, interactive, measureRef)}
            secondary={ref.second ? renderFlow(ref.second, interactive) : null}
          />
        ) : (
          renderFlow(ref, interactive, measureRef)
        )}
      </div>
    );
  };

  return (
    <div className='absolute inset-0 overflow-hidden'>
      <div ref={trackInnerRef} data-track-inner className='absolute inset-0'>
        {slot('prev', prev, { transform: `translateX(${prevSide})` })}
        {slot('center', center)}
        {slot('next', next, { transform: `translateX(${nextSide})` })}
      </div>
    </div>
  );
}
