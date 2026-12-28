import { describe, expect, it } from 'vitest';
import { externalPairKey, toOwnedColumns, viewRelationFrom } from './relationPair';
import { RELATION_ROLES, inverseRole, toRelationRole } from './roles';

describe('relationPair', () => {
  it.each(RELATION_ROLES)('%s はどちらの作品から登録しても同じ行になる', (role) => {
    expect(toOwnedColumns(7, 3, role)).toEqual(toOwnedColumns(3, 7, inverseRole(role)));
  });

  it.each(RELATION_ROLES)('%s は登録した側では同じ役割、相手側では逆の役割で見える', (role) => {
    const row = toOwnedColumns(7, 3, role);
    expect(viewRelationFrom(row, 7)).toEqual({ partnerId: 3, role });
    expect(viewRelationFrom(row, 3)).toEqual({ partnerId: 7, role: inverseRole(role) });
  });

  it('「前」として登録しても、続きの向きで保存する', () => {
    expect(toOwnedColumns(2, 1, 'prequel')).toEqual({
      contentId: 1,
      partnerContentId: 2,
      role: 'sequel',
      pairKey: 'c:1:2'
    });
  });

  it('種類が違っても、同じ組なら鍵が同じ（1 組 1 種類）', () => {
    expect(toOwnedColumns(1, 2, 'sequel').pairKey).toBe(toOwnedColumns(2, 1, 'related').pairKey);
  });

  it('自分自身とは結べない', () => {
    expect(() => toOwnedColumns(1, 1, 'related')).toThrow();
  });

  it('未所持の行は向きを変えずに読む', () => {
    const row = { contentId: 5, partnerContentId: null, role: 'prequel' as const };
    expect(viewRelationFrom(row, 5)).toEqual({ partnerId: null, role: 'prequel' });
    expect(externalPairKey(5, 'example.com/a')).toBe('u:5:example.com/a');
  });

  it('未知の役割は「関連」として読む', () => {
    expect(toRelationRole('sequel')).toBe('sequel');
    expect(toRelationRole('unknown')).toBe('related');
  });
});
