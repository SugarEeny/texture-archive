import { describe, expect, it } from 'vitest';
import { countArticleRefs } from './countArticleRefs';

describe('countArticleRefs', () => {
  it('種類ごとに数え、同じ参照の重複は 1 件', () => {
    const refs = [
      { kind: 'images', position: 1 },
      { kind: 'images', position: 1 },
      { kind: 'images', position: 2 },
      { kind: 'audio', position: 1 },
      { kind: 'video', position: 3 },
      { kind: 'other', position: 1 }
    ] as const;
    expect(countArticleRefs(refs)).toEqual({ images: 2, audio: 1, video: 1, other: 1 });
  });

  it('0 件の種類は含めない・参照が無ければ空', () => {
    expect(countArticleRefs([{ kind: 'audio', position: 2 }])).toEqual({ audio: 1 });
    expect(countArticleRefs([])).toEqual({});
  });

  it('束を渡すと、束が無い種類と枚数の範囲外の参照は数えない', () => {
    const refs = [
      { kind: 'images', position: 1 },
      { kind: 'images', position: 9 },
      { kind: 'video', position: 1 }
    ] as const;
    expect(countArticleRefs(refs, [{ kind: 'images', fileCount: 3 }])).toEqual({ images: 1 });
  });
});
