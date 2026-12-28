import { useMemo, type CSSProperties, type MouseEvent } from 'react';
import type { useDocumentViewerOrchestrator } from '../../../hooks/viewer/document/useDocumentViewerOrchestrator';
import type { DocBlock, DocumentModel } from '../../../utils/document/documentModel';
import type { DocumentViewerSettings } from '../../../utils/document/viewerSettings';
import { DocumentChunkBlocks } from './DocumentChunkBlocks';
import { DOCUMENT_PAGE_GAP as PAGE_GAP } from '../../../utils/document/paginationMeasure';
import { DocumentPageTrack } from './DocumentPageTrack';
import { DocumentScrollFlow } from './DocumentScrollFlow';

const FONT_STACK: Record<DocumentViewerSettings['fontFamily'], string> = {
  mincho: "'Hiragino Mincho ProN', 'Yu Mincho', 'Noto Serif JP', serif",
  gothic: "'Hiragino Kaku Gothic ProN', 'Yu Gothic', 'Noto Sans JP', sans-serif"
};

type DocumentViewerVm = ReturnType<typeof useDocumentViewerOrchestrator>;

interface DocumentSurfaceProps {
  vm: DocumentViewerVm;
  model: DocumentModel;
  onTap: (event: MouseEvent<HTMLElement>) => void;
}

/**
 * 本文の計測コンテナと、ページ送り / 連続スクロールの描画分岐。
 *
 * **padding は置かない**: useContainerSize（ResizeObserver）が content box を返すため、
 * padding を持たせるとオーケストレータ側の pageMargin 差引と二重になる。
 * 余白は viewport = コンテナ実測 - pageMargin*2 と中央寄せで表現し、safe-area と情報帯も
 * padding ではなく inset で確保する（box 自体を縮めれば実測値がそのまま本文領域になる）。
 */
export function DocumentSurface({ vm, model, onTap }: DocumentSurfaceProps) {
  const { settings, flowViewport, scrollMode, spreadActive } = vm;
  const { chunks, chunkIndex, localPage, nextRef, prevRef, refAt } = vm.paged;

  // 各チャンクのブロック slice は chunkIndex ごとに安定参照で持つ。DocumentPageTrack のスロットが
  // DocumentBlocks を共有・複製するため、参照が変わると再レンダーのたびに
  // 本文（2万文字）が再描画されてジャンクになる。見開きは1スロット2ページ・最大6フローを
  // 隣接チャンクをまたいで引くので、参照ごとに useMemo を並べず chunkIndex キャッシュにする
  const sliceCache = useMemo(
    () => new Map<number, DocBlock[]>(),
    // キャッシュ無効化トリガー。factory 本体では読まないため意図的
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [model.blocks, chunks]
  );
  const sliceOf = (i: number) => {
    const cached = sliceCache.get(i);
    if (cached) return cached;
    const slice = model.blocks.slice(
      chunks[i]?.blockStart ?? 0,
      chunks[i]?.blockEnd ?? model.blocks.length
    );
    sliceCache.set(i, slice);
    return slice;
  };
  const centerBlocks = sliceOf(chunkIndex);
  const nextBlocks = nextRef ? sliceOf(nextRef.chunkIndex) : null;
  const prevBlocks = prevRef ? sliceOf(prevRef.chunkIndex) : null;
  // 1ページ（ページ送り = カラム1枚 / 連続スクロール = 1画面）の block 方向サイズ。
  // 縦書き(vertical-rl)は block 軸が水平になるため幅がカラムの block-size になる。
  // 見開きでは半幅が渡るので、フルページ見出しは半ページを占有する。
  // 挿絵の上限（imageMaxBlockSize）とフルページ見出しの占有量（pageBlockSize）は同じ値だが
  // 意味が違う: 前者はページ送り専用の上限、後者は両モードで使う占有量
  const pageBlockSize =
    settings.writingMode === 'horizontal' ? flowViewport?.height : flowViewport?.width;

  // 見開きのスロット = 先頭ページ + その次ページ（純カーソル方式: 組み方はページ番号に依らない）。
  // 中央=(p, p+1) / 次=(p+2, p+3) / 前=(p-2, p-1) を refAt で引く。文書末尾では 2ページ目が null
  const spreadPage = (ref: ReturnType<typeof refAt>) =>
    !spreadActive || !ref ? undefined : { blocks: sliceOf(ref.chunkIndex), page: ref.page };

  const style: CSSProperties = {
    fontFamily: FONT_STACK[settings.fontFamily],
    fontSize: settings.fontSize,
    lineHeight: settings.lineHeight,
    // ページ送りは横スワイプを自前で扱う（ブラウザのパン・ズームに取られない）。
    // スクロールモードはネイティブのスクロールに任せる
    touchAction: scrollMode ? 'auto' : 'none',
    // 復元の再ピンが確定するまで本文を伏せる（挿絵デコード前のズレた初期位置のちらつき防止）。
    // opacity はレイアウト・実測に影響しないため、この間もページ格子の測定は正しく行える
    opacity: vm.restoreSettled ? 1 : 0,
    transition: 'opacity 150ms ease'
  };

  return (
    <div
      ref={vm.attachContainer}
      data-testid='document-surface'
      className='absolute top-[calc(var(--viewer-safe-top)+var(--doc-info-top))] right-[var(--viewer-safe-right)] bottom-[calc(var(--viewer-safe-bottom)+var(--doc-info-bottom))] left-[var(--viewer-safe-left)] flex items-center justify-center'
      style={style}
      onClick={onTap}
    >
      {flowViewport &&
        (scrollMode ? (
          <DocumentScrollFlow
            writingMode={settings.writingMode}
            viewport={flowViewport}
            pageMargin={settings.pageMargin}
            scrollRef={vm.scroll.scrollRef}
          >
            {vm.scroll.chunks
              .slice(vm.scroll.mount.start, vm.scroll.mount.end + 1)
              .map((chunk, i) => (
                <DocumentChunkBlocks
                  key={vm.scroll.mount.start + i}
                  index={vm.scroll.mount.start + i}
                  chunk={chunk}
                  blocks={model.blocks}
                  showRuby={settings.ruby}
                  imageUrls={vm.imageUrls}
                  pageBlockSize={pageBlockSize}
                />
              ))}
          </DocumentScrollFlow>
        ) : (
          // ページ送りは横スライドの3スロットトラック（両モード共通・境界は隣接チャンクを先読み描画）
          <DocumentPageTrack
            writingMode={settings.writingMode}
            viewport={flowViewport}
            spread={
              spreadActive ? { gutter: vm.spreadGutterPx, divider: settings.spreadDivider } : null
            }
            gap={PAGE_GAP}
            showRuby={settings.ruby}
            imageUrls={vm.imageUrls}
            imageMaxBlockSize={pageBlockSize}
            pageBlockSize={pageBlockSize}
            center={{ blocks: centerBlocks, page: localPage, second: spreadPage(refAt(1)) ?? null }}
            next={
              nextRef && nextBlocks
                ? { blocks: nextBlocks, page: nextRef.page, second: spreadPage(refAt(3)) ?? null }
                : null
            }
            prev={
              prevRef && prevBlocks
                ? { blocks: prevBlocks, page: prevRef.page, second: spreadPage(refAt(-1)) ?? null }
                : null
            }
            trackInnerRef={vm.swipe.attachTrackInner}
            flowRef={vm.paged.flowRef}
          />
        ))}
    </div>
  );
}
