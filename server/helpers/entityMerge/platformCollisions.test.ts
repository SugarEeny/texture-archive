// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { HttpError } from '../HttpError';
import { planInboxCollisions, assertPlatformTypeMergeable } from './platformCollisions';

describe('planInboxCollisions', () => {
  it('空配列なら何も捨てない', () => {
    expect(planInboxCollisions([])).toEqual({ dropToIds: [], dropFromIds: [] });
  });

  const cases = [
    { name: 'fromだけ印あり: to を捨てる', fromMarked: true, toMarked: false, drop: 'to' },
    { name: '両方印あり: from を捨てる', fromMarked: true, toMarked: true, drop: 'from' },
    { name: 'toだけ印あり: from を捨てる', fromMarked: false, toMarked: true, drop: 'from' },
    { name: 'どちらも印なし: from を捨てる', fromMarked: false, toMarked: false, drop: 'from' }
  ] as const;

  it.each(cases)('$name', ({ fromMarked, toMarked, drop }) => {
    const result = planInboxCollisions([{ fromId: 1, toId: 2, fromMarked, toMarked }]);
    expect(result).toEqual(
      drop === 'to' ? { dropToIds: [2], dropFromIds: [] } : { dropToIds: [], dropFromIds: [1] }
    );
  });

  it('複数組を組ごとに振り分ける', () => {
    const result = planInboxCollisions([
      { fromId: 1, toId: 2, fromMarked: true, toMarked: false },
      { fromId: 3, toId: 4, fromMarked: false, toMarked: false },
      { fromId: 5, toId: 6, fromMarked: true, toMarked: false }
    ]);
    expect(result).toEqual({ dropToIds: [2, 6], dropFromIds: [3] });
  });
});

describe('assertPlatformTypeMergeable', () => {
  const ok = [
    { name: '同じ種別で作品あり', fromType: 'a', toType: 'a', fromContents: 3, fromContracts: 2 },
    { name: '違う種別でも 0 件', fromType: 'a', toType: 'b', fromContents: 0, fromContracts: 0 }
  ];
  it.each(ok)('$name は通る', ({ name: _n, ...args }) => {
    expect(() => assertPlatformTypeMergeable(args)).not.toThrow();
  });

  const ng = [
    { name: '作品のみ', fromContents: 2, fromContracts: 0 },
    { name: '契約のみ', fromContents: 0, fromContracts: 1 },
    { name: '両方', fromContents: 2, fromContracts: 1 }
  ];
  it.each(ng)('種別違いで $name があると 409', ({ name: _n, fromContents, fromContracts }) => {
    try {
      assertPlatformTypeMergeable({ fromType: 'a', toType: 'b', fromContents, fromContracts });
      expect.unreachable();
    } catch (e) {
      expect(e).toBeInstanceOf(HttpError);
      expect((e as HttpError).status).toBe(409);
      expect((e as HttpError).message).toContain(`作品 ${fromContents}件・契約 ${fromContracts}件`);
    }
  });
});
