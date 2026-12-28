import type { DocBlock } from '../../../utils/document/documentModel';
import { segmentInline } from '../../../utils/document/inlineSegments';

/** ブロック本文をルビ・装飾の境界で分割して描画する（rt はオフセット空間に参加しない） */
export function DocumentInlineText({ block, showRuby }: { block: DocBlock; showRuby: boolean }) {
  const segments = segmentInline(block.text, block.rubies, block.decorations);
  return (
    <>
      {segments.map(seg => {
        const base = block.text.slice(seg.start, seg.end);
        const style = seg.emphasisDots ? { textEmphasis: 'filled sesame' } : undefined;
        const body =
          seg.ruby !== null && showRuby ? (
            <ruby>
              {base}
              <rt>{seg.ruby}</rt>
            </ruby>
          ) : (
            base
          );
        if (!seg.emphasisDots && !seg.bold) return <span key={seg.start}>{body}</span>;
        return (
          <span key={seg.start} style={style} className={seg.bold ? 'font-bold' : undefined}>
            {body}
          </span>
        );
      })}
    </>
  );
}
