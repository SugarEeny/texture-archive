import { describe, it, expect } from 'vitest';
import { creatorDisplayLabel } from './creatorDisplayLabel';

describe('creatorDisplayLabel', () => {
  it('区別用テキストがあれば名前の後ろに全角括弧で添える', () => {
    expect(creatorDisplayLabel({ name: '山田太郎', distinguishingText: '声優' })).toBe(
      '山田太郎（声優）'
    );
  });

  it('区別用テキストが無ければ名前だけ', () => {
    expect(creatorDisplayLabel({ name: '山田太郎', distinguishingText: null })).toBe('山田太郎');
  });

  it('空白だけの区別用テキストは無いものとして扱う', () => {
    expect(creatorDisplayLabel({ name: '山田太郎', distinguishingText: '  ' })).toBe('山田太郎');
  });
});
