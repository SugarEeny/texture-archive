import { memo, useMemo } from 'react';
import type { DocChunk } from '../../../utils/document/chunking';
import type { DocBlock } from '../../../utils/document/documentModel';
import { DocumentBlocks } from './DocumentBlocks';

interface DocumentChunkBlocksProps {
  /** チャンク index。スクロール実測（chunkExtents）が data-doc-chunk として読む */
  index: number;
  chunk: DocChunk;
  /** モデル全体のブロック列（チャンク範囲はこの中から切り出す） */
  blocks: DocBlock[];
  showRuby: boolean;
  imageUrls: ReadonlyMap<string, string>;
  /** 1画面の block 方向サイズ（px）。フルページ見出し（大見出し）が占有する */
  pageBlockSize?: number;
}

/**
 * 連続スクロールモードの1チャンク分の本文。
 *
 * **memo 境界としてここが要**: スクロール中は毎フレーム親が再レンダーされるため、
 * これを memo にしないと数万文字ぶんの reconciliation が毎フレーム走る。
 * slice も useMemo しないと参照が変わって memo が効かない。
 */
export const DocumentChunkBlocks = memo(function DocumentChunkBlocks({
  index,
  chunk,
  blocks,
  showRuby,
  imageUrls,
  pageBlockSize
}: DocumentChunkBlocksProps) {
  const slice = useMemo(
    () => blocks.slice(chunk.blockStart, chunk.blockEnd),
    [blocks, chunk.blockStart, chunk.blockEnd]
  );
  return (
    <div data-doc-chunk={index}>
      {/* 挿絵の block 軸はスクロール方向（無限）なので上限（imageMaxBlockSize）を設けない。
          inline 軸は maxInlineSize:100% で画面に収まる（DocumentBlocks 側）。
          pageBlockSize は上限ではなく大見出しの占有量なのでスクロールでも渡す */}
      <DocumentBlocks
        blocks={slice}
        showRuby={showRuby}
        imageUrls={imageUrls}
        pageBlockSize={pageBlockSize}
      />
    </div>
  );
});
