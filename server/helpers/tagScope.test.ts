// @vitest-environment node
import { describe, it, expect } from 'vitest';
import type { AccessScope } from './contentScope';
import { canSeeAdultTags, tagVisibleWhere, assignmentVisibleWhere, isTagVisible } from './tagScope';

const scope = (over: Partial<AccessScope>): AccessScope => ({
  userId: 'u',
  isAdmin: false,
  allowedMaturityIds: null,
  allowUnrated: false,
  ...over
});

describe('canSeeAdultTags', () => {
  it('admin は見える', () => {
    expect(canSeeAdultTags(scope({ isAdmin: true, allowedMaturityIds: ['all'] }))).toBe(true);
  });

  it('制限の無い人（許可行 0 件）は見える', () => {
    expect(canSeeAdultTags(scope({ allowedMaturityIds: null }))).toBe(true);
  });

  it('R18 を許可された人は見える', () => {
    expect(canSeeAdultTags(scope({ allowedMaturityIds: ['all', 'r18'] }))).toBe(true);
    expect(canSeeAdultTags(scope({ allowedMaturityIds: ['r18'] }))).toBe(true);
  });

  it('R18 を許可されていない人は見えない', () => {
    expect(canSeeAdultTags(scope({ allowedMaturityIds: ['all'] }))).toBe(false);
  });

  // 未設定作品の可否は作品だけの規則。タグには効かせない
  it('allowUnrated はタグの可否を変えない', () => {
    expect(canSeeAdultTags(scope({ allowedMaturityIds: ['all'], allowUnrated: true }))).toBe(false);
    expect(
      canSeeAdultTags(scope({ allowedMaturityIds: ['all', 'r18'], allowUnrated: false }))
    ).toBe(true);
  });
});

describe('where 断片', () => {
  const blocked = scope({ allowedMaturityIds: ['all'] });
  const open = scope({ allowedMaturityIds: null });

  it('見えない人には成人向けでないタグだけに絞る', () => {
    expect(tagVisibleWhere(blocked)).toEqual({ adult: false });
    expect(assignmentVisibleWhere(blocked)).toEqual({ tag: { adult: false } });
  });

  it('見える人には条件を付けない', () => {
    expect(tagVisibleWhere(open)).toBeUndefined();
    expect(assignmentVisibleWhere(open)).toBeUndefined();
  });
});

describe('isTagVisible', () => {
  it('成人向けでないタグは誰にでも見える', () => {
    expect(isTagVisible(scope({ allowedMaturityIds: ['all'] }), false)).toBe(true);
  });

  it('成人向けのタグは見られる人にだけ見える', () => {
    expect(isTagVisible(scope({ allowedMaturityIds: ['all'] }), true)).toBe(false);
    expect(isTagVisible(scope({ allowedMaturityIds: ['all', 'r18'] }), true)).toBe(true);
  });
});
