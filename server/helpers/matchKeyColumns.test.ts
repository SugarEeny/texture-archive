import { describe, it, expect } from 'vitest';
import { fillMatchKeys } from './matchKeyColumns';

describe('fillMatchKeys', () => {
  it('create: title からキーを補う', () => {
    const args = { data: { title: 'サイバーパンク', other: 1 } };
    const out = fillMatchKeys('Content', 'create', args);
    expect(out).toEqual({
      data: { title: 'サイバーパンク', other: 1, titleKey: 'さいばーぱんく' }
    });
    expect(args.data).not.toHaveProperty('titleKey');
  });

  it('create: name を持つモデルは nameKey', () => {
    expect(fillMatchKeys('Creator', 'create', { data: { name: 'ABC' } })).toEqual({
      data: { name: 'ABC', nameKey: 'abc' }
    });
  });

  it('createMany / createManyAndReturn: 配列と単体の両方', () => {
    const a = fillMatchKeys('Tag', 'createMany', { data: [{ title: 'ア' }, { title: 'B' }] });
    expect(a).toEqual({
      data: [
        { title: 'ア', titleKey: 'あ' },
        { title: 'B', titleKey: 'b' }
      ]
    });
    const b = fillMatchKeys('Tag', 'createManyAndReturn', { data: { title: 'ア' } });
    expect(b).toEqual({ data: { title: 'ア', titleKey: 'あ' } });
  });

  it('update / updateMany / updateManyAndReturn: 元の列があれば補う', () => {
    for (const op of ['update', 'updateMany', 'updateManyAndReturn']) {
      expect(fillMatchKeys('Series', op, { where: {}, data: { title: 'カ' } })).toEqual({
        where: {},
        data: { title: 'カ', titleKey: 'か' }
      });
    }
  });

  it('{ set } 形式を扱う', () => {
    expect(fillMatchKeys('Creator', 'update', { data: { name: { set: 'カ' } } })).toEqual({
      data: { name: { set: 'カ' }, nameKey: 'か' }
    });
  });

  it('元の列を含まない update ではキーを足さない', () => {
    const args = { where: {}, data: { iconPath: 'x' } };
    expect(fillMatchKeys('Creator', 'update', args)).toEqual(args);
  });

  it('upsert: create と update の両側', () => {
    const out = fillMatchKeys('Publisher', 'upsert', {
      where: {},
      create: { name: 'カ' },
      update: { name: 'キ' }
    });
    expect(out).toEqual({
      where: {},
      create: { name: 'カ', nameKey: 'か' },
      update: { name: 'キ', nameKey: 'き' }
    });
    const noName = fillMatchKeys('Publisher', 'upsert', {
      where: {},
      create: { name: 'カ' },
      update: { iconPath: 'x' }
    });
    expect(noName).toEqual({
      where: {},
      create: { name: 'カ', nameKey: 'か' },
      update: { iconPath: 'x' }
    });
  });

  it('入れ子の別名: create 単体 / 配列 / createMany', () => {
    expect(
      fillMatchKeys('Creator', 'create', {
        data: { name: 'ア', aliases: { create: { name: 'イ' } } }
      })
    ).toEqual({
      data: { name: 'ア', nameKey: 'あ', aliases: { create: { name: 'イ', nameKey: 'い' } } }
    });
    expect(
      fillMatchKeys('Tag', 'create', {
        data: { title: 'ア', aliases: { create: [{ name: 'イ' }, { name: 'ウ' }] } }
      })
    ).toEqual({
      data: {
        title: 'ア',
        titleKey: 'あ',
        aliases: {
          create: [
            { name: 'イ', nameKey: 'い' },
            { name: 'ウ', nameKey: 'う' }
          ]
        }
      }
    });
    expect(
      fillMatchKeys('Series', 'update', {
        data: { aliases: { createMany: { data: [{ name: 'イ' }] } } }
      })
    ).toEqual({
      data: { aliases: { createMany: { data: [{ name: 'イ', nameKey: 'い' }] } } }
    });
  });

  it('Publisher: nameReading からも nameReadingKey を補う', () => {
    expect(
      fillMatchKeys('Publisher', 'create', { data: { name: 'ア', nameReading: 'カナ' } })
    ).toEqual({
      data: { name: 'ア', nameKey: 'あ', nameReading: 'カナ', nameReadingKey: 'かな' }
    });
  });

  it('読みを null にすると nameReadingKey も null にする', () => {
    expect(fillMatchKeys('Publisher', 'update', { data: { nameReading: null } })).toEqual({
      data: { nameReading: null, nameReadingKey: null }
    });
    expect(fillMatchKeys('Publisher', 'update', { data: { nameReading: { set: null } } })).toEqual({
      data: { nameReading: { set: null }, nameReadingKey: null }
    });
  });

  it('読みを含まない update では nameReadingKey を足さない', () => {
    expect(fillMatchKeys('Publisher', 'update', { data: { name: 'イ' } })).toEqual({
      data: { name: 'イ', nameKey: 'い' }
    });
  });

  it('対象外のモデル・操作には触らない', () => {
    const args = { data: { name: 'ア' } };
    expect(fillMatchKeys('Role', 'create', args)).toBe(args);
    expect(fillMatchKeys('Creator', 'findMany', args)).toBe(args);
    expect(fillMatchKeys('Creator', 'create', undefined)).toBeUndefined();
  });
});
