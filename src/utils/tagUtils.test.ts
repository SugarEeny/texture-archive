import { describe, it, expect } from 'vitest';
import { formatTagName, sharedTagNames } from './tagUtils';

const shared = sharedTagNames([
  { name: '山田花子' },
  { name: '山田花子' },
  { name: '佐藤太郎' },
  { name: '制服' }
]);

describe('sharedTagNames', () => {
  it('2 つ以上のタグが持つ名前だけを集める', () => {
    expect([...shared]).toEqual(['山田花子']);
  });

  it('同じ一覧には同じ結果を使い回す（行ごとに数え直さない）', () => {
    const tags = [{ name: 'A' }, { name: 'A' }];
    expect(sharedTagNames(tags)).toBe(sharedTagNames(tags));
  });
});

describe('formatTagName', () => {
  it('同名のタグがほかにあれば「タグ名 (親名)」にする', () => {
    expect(formatTagName({ name: '山田花子', primaryParentTitle: '作品A' }, shared)).toBe(
      '山田花子 (作品A)'
    );
  });

  it('同名のタグが無ければ、親がいてもタグ名だけにする', () => {
    expect(formatTagName({ name: '佐藤太郎', primaryParentTitle: '作品A' }, shared)).toBe(
      '佐藤太郎'
    );
  });

  it('同名のタグがあっても、親がいなければタグ名だけにする', () => {
    expect(formatTagName({ name: '山田花子', primaryParentTitle: null }, shared)).toBe('山田花子');
    expect(formatTagName({ name: '山田花子' }, shared)).toBe('山田花子');
  });
});
