import { describe, expect, it } from 'vitest';
import { segmentInline } from './inlineSegments';

describe('segmentInline', () => {
  it('ルビも装飾も無ければ全体が1セグメント', () => {
    expect(segmentInline('あいう', [], [])).toEqual([
      { start: 0, end: 3, ruby: null, emphasisDots: false, bold: false }
    ]);
  });

  it('ルビ範囲の前後でセグメントが分かれる', () => {
    const segs = segmentInline('あ漢字う', [{ start: 1, end: 3, ruby: 'かんじ' }], []);
    expect(segs).toEqual([
      { start: 0, end: 1, ruby: null, emphasisDots: false, bold: false },
      { start: 1, end: 3, ruby: 'かんじ', emphasisDots: false, bold: false },
      { start: 3, end: 4, ruby: null, emphasisDots: false, bold: false }
    ]);
  });

  it('装飾範囲が反映される', () => {
    const segs = segmentInline('あいうえ', [], [{ start: 1, end: 3, kind: 'emphasisDots' }]);
    expect(segs).toEqual([
      { start: 0, end: 1, ruby: null, emphasisDots: false, bold: false },
      { start: 1, end: 3, ruby: null, emphasisDots: true, bold: false },
      { start: 3, end: 4, ruby: null, emphasisDots: false, bold: false }
    ]);
  });

  it('ルビと装飾が交差してもルビ範囲は分割されない（装飾はルビ全体へ波及）', () => {
    const segs = segmentInline(
      'あ漢字う',
      [{ start: 1, end: 3, ruby: 'かんじ' }],
      [{ start: 2, end: 4, kind: 'bold' }]
    );
    expect(segs).toEqual([
      { start: 0, end: 1, ruby: null, emphasisDots: false, bold: false },
      { start: 1, end: 3, ruby: 'かんじ', emphasisDots: false, bold: true },
      { start: 3, end: 4, ruby: null, emphasisDots: false, bold: true }
    ]);
  });

  it('空文字列は空配列', () => {
    expect(segmentInline('', [], [])).toEqual([]);
  });
});
