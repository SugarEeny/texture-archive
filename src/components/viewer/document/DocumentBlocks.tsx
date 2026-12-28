import { memo } from 'react';
import type { DocBlock } from '../../../utils/document/documentModel';
import { DocumentHeadingBlock } from './DocumentHeadingBlock';
import { DocumentInlineText } from './DocumentInlineText';

interface DocumentBlocksProps {
  blocks: DocBlock[];
  showRuby: boolean;
  /** epub 挿絵の imageKey → objectURL。txt では空 Map */
  imageUrls: ReadonlyMap<string, string>;
  /**
   * 挿絵の block 方向の最大サイズ（px）= カラム 1 枚分。
   * multicol 内では親要素の高さが auto でパーセント指定が解決しないため px で渡す
   * （超過するとカラムをはみ出しページ格子が壊れる）。
   * 連続スクロールでは block 軸がスクロール方向（無限）なので渡さない = 制限しない。
   */
  imageMaxBlockSize?: number;
  /**
   * 1ページ（ページ送り = カラム1枚 / 連続スクロール = 1画面）の block 方向サイズ（px）。
   * フルページ見出し（青空の大見出し）がこの高さを占有して中央表示する。
   * imageMaxBlockSize と同じ理由で px。こちらは「占有量」であり「上限」ではないため、
   * 挿絵と違って連続スクロールでも渡す（大見出しは両モードで1ページ/1画面を使う）。
   */
  pageBlockSize?: number;
  /**
   * オフセット空間に参加するか（既定 true）。false のときは data-doc-offset を出さない。
   * DocumentPageTrack の prev/next スロットは同一チャンクを複製描画するため、offset が重複すると
   * domOffsets.resolveDomAnchor のコンテナ全体二分探索（ハイライト/計測）が壊れる。装飾用の複製は
   * false にして center スロットのみが offset を持つようにする。
   */
  interactive?: boolean;
}

/** ドキュメントモデルのブロック列を描画する。data-doc-offset が DOM↔オフセット変換の契約 */
export const DocumentBlocks = memo(function DocumentBlocks({
  blocks,
  showRuby,
  imageUrls,
  imageMaxBlockSize,
  pageBlockSize,
  interactive = true
}: DocumentBlocksProps) {
  // false のときは undefined を渡し data-doc-offset 属性自体を出さない（offset 空間に参加しない）
  const offsetAttr = (offset: number) => (interactive ? offset : undefined);
  return (
    <>
      {blocks.map(block => {
        // 章区切り / ［＃改ページ］ の強制改ページ。連続スクロールは multicol でないため no-op
        const breakBefore = block.breakBefore ? ('column' as const) : undefined;
        switch (block.type) {
          case 'heading':
            return (
              <DocumentHeadingBlock
                key={block.offset}
                block={block}
                showRuby={showRuby}
                pageBlockSize={pageBlockSize}
                offsetAttr={offsetAttr(block.offset)}
                breakBefore={breakBefore}
              />
            );
          case 'image': {
            const url = imageUrls.get(block.imageKey);
            return (
              <div
                key={block.offset}
                data-doc-offset={offsetAttr(block.offset)}
                className='[break-inside:avoid]'
                style={{ breakBefore }}
              >
                {url ? (
                  <img
                    src={url}
                    alt={block.alt}
                    className='mx-auto block object-contain'
                    style={{ maxBlockSize: imageMaxBlockSize, maxInlineSize: '100%' }}
                  />
                ) : null}
              </div>
            );
          }
          case 'pageBreak':
            // フラグを落とされても要素は残す（domOffsets の要素アンカー契約）
            return (
              <div
                key={block.offset}
                data-doc-offset={offsetAttr(block.offset)}
                style={{ breakBefore }}
                aria-hidden
              />
            );
          default:
            return (
              <p
                key={block.offset}
                data-doc-offset={offsetAttr(block.offset)}
                className='[min-block-size:1lh] [margin-block:0]'
                style={{
                  breakBefore,
                  marginInlineStart: block.indent ? `${block.indent}em` : undefined,
                  textAlign: block.align === 'end' ? 'end' : undefined
                }}
              >
                <DocumentInlineText block={block} showRuby={showRuby} />
              </p>
            );
        }
      })}
    </>
  );
});
