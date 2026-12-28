import { describe, expect, it } from 'vitest';
import { CREATOR_TYPE_ID_PATTERN, isValidCreatorTypeId } from './creatorTypeId';

// サーバ（creatorTypeGuards.ts）と同じ規則。ここが緩いと 400 が返ってきて初めて分かる
describe('isValidCreatorTypeId', () => {
  it.each(['author', 'producer', 'voice-2', 'a', 'a'.repeat(32)])('%s は妥当', (id) => {
    expect(isValidCreatorTypeId(id)).toBe(true);
  });

  it.each([
    ['', '空'],
    ['Producer', '大文字'],
    ['pro ducer', '空白'],
    ['プロデュース', '日本語'],
    ['a_b', 'アンダースコア'],
    ['a'.repeat(33), '33 文字']
  ])('%s（%s）は不正', (id) => {
    expect(isValidCreatorTypeId(id)).toBe(false);
  });

  it('パターンはサーバと同じ ^[a-z0-9-]{1,32}$', () => {
    expect(CREATOR_TYPE_ID_PATTERN.source).toBe('^[a-z0-9-]{1,32}$');
  });
});
