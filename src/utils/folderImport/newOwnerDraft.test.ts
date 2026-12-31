import { describe, it, expect } from 'vitest';
import { resolveOwner, suggestOwners, type OwnerDraft, type OwnerOption } from './newOwnerDraft';

const option = (id: number, name: string, usageCount = 0, aliases: string[] = []): OwnerOption => ({
  id,
  name,
  usageCount,
  aliases
});
const OPTIONS = [option(1, '月灯り文庫', 3), option(2, '月灯り工房', 42, ['TSUKIAKARI'])];
const draft = (over: Partial<OwnerDraft>): OwnerDraft => ({
  kind: 'publisher',
  name: '',
  pickedId: null,
  ...over
});

describe('resolveOwner', () => {
  it('同じ名前・別名があれば、新しく作らずそれを使う', () => {
    for (const name of [' 月灯り工房 ', 'TSUKIAKARI']) {
      expect(resolveOwner(draft({ name }), OPTIONS)).toEqual({
        owner: { kind: 'publisher', id: 2, name: '月灯り工房' },
        note: '登録済みのサークル ・ 42 作品'
      });
    }
  });

  it('無い名前は新しく作る。一覧が読めるまでは決めない', () => {
    expect(resolveOwner(draft({ name: '月灯り' }), OPTIONS)).toEqual({
      owner: { kind: 'publisher', id: null, name: '月灯り' },
      note: '「月灯り」を新しく作ります'
    });
    expect(resolveOwner(draft({ name: '月灯り' }), null).owner).toBeNull();
    expect(resolveOwner(draft({}), OPTIONS).owner).toBeNull();
  });

  it('同じ名前の作者が 2 人いれば、一覧から選んでもらう', () => {
    const twins = [option(5, '朝凪'), option(6, '朝凪')];
    const author = draft({ kind: 'author', name: '朝凪' });
    expect(resolveOwner(author, twins).owner).toBeNull();
    expect(resolveOwner({ ...author, pickedId: 6 }, twins).owner).toMatchObject({ id: 6 });
  });

  it('不明は名前が要らない', () => {
    expect(resolveOwner(draft({ kind: 'unknown' }), null).owner).toEqual({ kind: 'unknown' });
  });
});

it('suggestOwners は作品の多い順に出し、選んだ後は出さない', () => {
  expect(suggestOwners(OPTIONS, draft({ name: '月灯り' })).map((o) => o.id)).toEqual([2, 1]);
  expect(suggestOwners(OPTIONS, draft({ name: '月灯り工房', pickedId: 2 }))).toEqual([]);
  expect(suggestOwners(OPTIONS, draft({}))).toEqual([]);
});
