// @vitest-environment node
import { describe, it, expect } from 'vitest';
import {
  isUnrestricted,
  maturityWhere,
  withMaturity,
  isContentVisible,
  type AccessScope
} from './contentScope';

const scope = (over: Partial<AccessScope> = {}): AccessScope => ({
  userId: 'u1',
  isAdmin: false,
  allowedMaturityIds: null,
  allowUnrated: false,
  ...over
});

describe('isUnrestricted', () => {
  it('admin は常に無制限', () => {
    expect(isUnrestricted(scope({ isAdmin: true, allowedMaturityIds: ['all'] }))).toBe(true);
  });

  it('許可行が0件（null）なら無制限', () => {
    expect(isUnrestricted(scope())).toBe(true);
  });

  it('許可 id が指定されていれば制限あり', () => {
    expect(isUnrestricted(scope({ allowedMaturityIds: ['all'] }))).toBe(false);
  });
});

describe('maturityWhere', () => {
  it('無制限なら undefined（余計な条件を足さない）', () => {
    expect(maturityWhere(scope())).toBeUndefined();
    expect(maturityWhere(scope({ isAdmin: true }))).toBeUndefined();
  });

  it('制限あり・未設定作品を許可しない場合は in のみ', () => {
    expect(maturityWhere(scope({ allowedMaturityIds: ['all'] }))).toEqual({
      maturityRatingId: { in: ['all'] }
    });
  });

  it('未設定作品を許可する場合は null を OR に含める', () => {
    expect(maturityWhere(scope({ allowedMaturityIds: ['all'], allowUnrated: true }))).toEqual({
      OR: [{ maturityRatingId: { in: ['all'] } }, { maturityRatingId: null }]
    });
  });
});

describe('withMaturity', () => {
  it('無制限なら where をそのまま返す', () => {
    const where = { deletedAt: null };
    expect(withMaturity(where, scope())).toEqual(where);
  });

  // Object.assign でマージすると where.maturityRatingId を上書きしてしまい、
  // ユーザー指定の mr パラメータが強制条件に勝つ
  it('ユーザー指定の maturityRatingId を上書きせず AND に積む', () => {
    const where = { maturityRatingId: { in: ['r18'] } };
    const result = withMaturity(where, scope({ allowedMaturityIds: ['all'] }));

    expect(result.maturityRatingId).toEqual({ in: ['r18'] });
    expect(result.AND).toEqual([{ maturityRatingId: { in: ['all'] } }]);
  });

  // buildScopeFilter は creatorId 指定時に where.OR をトップレベル代入する
  it('既存の OR を壊さない', () => {
    const where = { OR: [{ contentSubscription: { authorId: 1 } }] };
    const result = withMaturity(where, scope({ allowedMaturityIds: ['all'] }));

    expect(result.OR).toEqual([{ contentSubscription: { authorId: 1 } }]);
    expect(result.AND).toHaveLength(1);
  });

  it('既存の AND 配列に追記する（置き換えない）', () => {
    const where = { AND: [{ title: { contains: 'foo' } }] };
    const result = withMaturity(where, scope({ allowedMaturityIds: ['all'] }));

    expect(result.AND).toHaveLength(2);
    expect((result.AND as object[])[0]).toEqual({ title: { contains: 'foo' } });
  });

  it('AND が単一オブジェクトでも配列化して追記する', () => {
    const where = { AND: { title: { contains: 'foo' } } };
    const result = withMaturity(where, scope({ allowedMaturityIds: ['all'] }));
    expect(result.AND).toHaveLength(2);
  });
});

describe('isContentVisible', () => {
  it('無制限なら常に true', () => {
    expect(isContentVisible(scope(), 'r18')).toBe(true);
    expect(isContentVisible(scope({ isAdmin: true, allowedMaturityIds: ['all'] }), 'r18')).toBe(
      true
    );
  });

  it('許可集合に含まれる場合のみ true', () => {
    const s = scope({ allowedMaturityIds: ['all'] });
    expect(isContentVisible(s, 'all')).toBe(true);
    expect(isContentVisible(s, 'r18')).toBe(false);
  });

  // レーティング未設定の作品は現存データに普通にあるため、既定で隠す
  it('未設定作品は allowUnrated に従う', () => {
    expect(isContentVisible(scope({ allowedMaturityIds: ['all'] }), null)).toBe(false);
    expect(isContentVisible(scope({ allowedMaturityIds: ['all'], allowUnrated: true }), null)).toBe(
      true
    );
  });
});
