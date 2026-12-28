import { describe, it, expect } from 'vitest';
import { formatTagName } from './tagUtils';

describe('formatTagName', () => {
  it('primaryParentTitle がない場合はタグ名のみ返す', () => {
    expect(formatTagName('キャラA')).toBe('キャラA');
  });

  it('primaryParentTitle が null の場合はタグ名のみ返す', () => {
    expect(formatTagName('キャラA', null)).toBe('キャラA');
  });

  it('primaryParentTitle がある場合は「タグ名 (親名)」を返す', () => {
    expect(formatTagName('山田花子', '作品A')).toBe('山田花子 (作品A)');
  });
});
