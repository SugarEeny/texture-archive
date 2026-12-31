import { describe, expect, it } from 'vitest';
import { applyMasterFilters, countActiveFilters, setMasterFilterValue } from './applyMasterFilters';
import type { MasterFilterDef, MasterFilterValues } from './types';

/** テスト用の最小フィクスチャ型。実画面（クリエイター等）の形は模していない */
interface Item {
  id: string;
  roles: string[];
  hasAlias: boolean;
  amount: number | null;
  usage: number;
  category: string | null;
}

const items: readonly Item[] = [
  { id: '1', roles: ['illustrator'], hasAlias: true, amount: 100, usage: 3, category: 'A' },
  { id: '2', roles: ['writer'], hasAlias: false, amount: null, usage: 0, category: null },
  {
    id: '3',
    roles: ['illustrator', 'writer'],
    hasAlias: false,
    amount: 500,
    usage: 1,
    category: 'B'
  }
];

const rolesDef: MasterFilterDef<Item> = {
  kind: 'multi',
  key: 'roles',
  label: '役割',
  options: [
    { id: 'illustrator', label: 'イラストレーター' },
    { id: 'writer', label: '作家' }
  ],
  resolveLabel: (id) =>
    id === 'illustrator' ? 'イラストレーター' : id === 'writer' ? '作家' : null,
  valuesOf: (item) => item.roles
};

const aliasDef: MasterFilterDef<Item> = {
  kind: 'presence',
  key: 'alias',
  label: '別名',
  has: (item) => item.hasAlias
};

const categoryDef: MasterFilterDef<Item> = {
  kind: 'choice',
  key: 'category',
  label: 'カテゴリ',
  options: [
    { id: 'A', label: 'カテゴリA' },
    { id: 'B', label: 'カテゴリB' }
  ],
  valueOf: (item) => item.category
};

const amountDef: MasterFilterDef<Item> = {
  kind: 'range',
  key: 'amount',
  label: '金額',
  unit: '円',
  valueOf: (item) => item.amount
};

const onlyUsedDef: MasterFilterDef<Item> = {
  kind: 'only',
  key: 'onlyUsed',
  label: '使用中のみ',
  test: (item) => item.usage > 0
};

describe('applyMasterFilters', () => {
  it('values が空なら items をそのまま（同じ参照で）返す', () => {
    const result = applyMasterFilters(items, [rolesDef], {});
    expect(result).toBe(items);
  });

  it('multi: valuesOf(item) と ids の交差が1つ以上あれば一致する（OR）', () => {
    const values: MasterFilterValues = { roles: { kind: 'multi', ids: ['illustrator'] } };
    const result = applyMasterFilters(items, [rolesDef], values);
    expect(result.map((item) => item.id)).toEqual(['1', '3']);
  });

  describe('multi の除外と AND', () => {
    const withNoRole: readonly Item[] = [...items, { ...items[1], id: '4', roles: [] }];
    const idsFor = (value: Omit<Extract<MasterFilterValues[string], { kind: 'multi' }>, 'kind'>) =>
      applyMasterFilters(withNoRole, [rolesDef], { roles: { kind: 'multi', ...value } }).map(
        (item) => item.id
      );

    it('除外だけなら、当てはまる行を外して残りを通す（値を持たない行も残る）', () => {
      expect(idsFor({ ids: [], excludeIds: ['writer'] })).toEqual(['1', '4']);
    });

    it('除外は選んだどれか 1 つに当てはまれば外す（match が and でも同じ）', () => {
      expect(idsFor({ ids: [], excludeIds: ['illustrator', 'writer'], match: 'and' })).toEqual([
        '4'
      ]);
    });

    it('含むと除外を同時に指定すると、含むに当たって除外に当たらない行だけ通す', () => {
      expect(idsFor({ ids: ['illustrator'], excludeIds: ['writer'] })).toEqual(['1']);
    });

    it('match が and なら、選んだ値をすべて持つ行だけ通す', () => {
      expect(idsFor({ ids: ['illustrator', 'writer'] })).toEqual(['1', '2', '3']);
      expect(idsFor({ ids: ['illustrator', 'writer'], match: 'and' })).toEqual(['3']);
    });

    it('match だけが残っている値は効いていない（同じ参照を返す）', () => {
      const values: MasterFilterValues = { roles: { kind: 'multi', ids: [], match: 'and' } };
      expect(applyMasterFilters(items, [rolesDef], values)).toBe(items);
      expect(countActiveFilters(values)).toBe(0);
    });
  });

  it('presence: yes は has()=true の行だけ通す', () => {
    const values: MasterFilterValues = { alias: { kind: 'presence', value: 'yes' } };
    const result = applyMasterFilters(items, [aliasDef], values);
    expect(result.map((item) => item.id)).toEqual(['1']);
  });

  it('presence: no は has()=false の行だけ通す', () => {
    const values: MasterFilterValues = { alias: { kind: 'presence', value: 'no' } };
    const result = applyMasterFilters(items, [aliasDef], values);
    expect(result.map((item) => item.id)).toEqual(['2', '3']);
  });

  it('複数の def を指定すると AND で絞り込む', () => {
    const values: MasterFilterValues = {
      roles: { kind: 'multi', ids: ['writer'] },
      alias: { kind: 'presence', value: 'no' }
    };
    const result = applyMasterFilters(items, [rolesDef, aliasDef], values);
    expect(result.map((item) => item.id)).toEqual(['2', '3']);
  });

  it('choice: valueOf(item) === value の行だけ通す（null は当たらない）', () => {
    const values: MasterFilterValues = { category: { kind: 'choice', value: 'B' } };
    const result = applyMasterFilters(items, [categoryDef], values);
    expect(result.map((item) => item.id)).toEqual(['3']);
  });

  it('range: min のみでも下限以上（含む）の行を通す。valueOf が null の行は除外', () => {
    const values: MasterFilterValues = { amount: { kind: 'range', min: 200, max: null } };
    const result = applyMasterFilters(items, [amountDef], values);
    expect(result.map((item) => item.id)).toEqual(['3']);
  });

  it('range: max のみでも上限以下（含む）の行を通す', () => {
    const values: MasterFilterValues = { amount: { kind: 'range', min: null, max: 100 } };
    const result = applyMasterFilters(items, [amountDef], values);
    expect(result.map((item) => item.id)).toEqual(['1']);
  });

  it('range: min/max 両方指定すると両端含む区間で絞り込む', () => {
    const values: MasterFilterValues = { amount: { kind: 'range', min: 100, max: 500 } };
    const result = applyMasterFilters(items, [amountDef], values);
    expect(result.map((item) => item.id)).toEqual(['1', '3']);
  });

  it('range: min > max でも入れ替えず、結果が0件になる', () => {
    const values: MasterFilterValues = { amount: { kind: 'range', min: 600, max: 100 } };
    const result = applyMasterFilters(items, [amountDef], values);
    expect(result).toEqual([]);
  });

  it('only: test(item) が true の行だけ通す', () => {
    const values: MasterFilterValues = { onlyUsed: { kind: 'only' } };
    const result = applyMasterFilters(items, [onlyUsedDef], values);
    expect(result.map((item) => item.id)).toEqual(['1', '3']);
  });

  it('values に対応する def が無いキーは無視する（効いている条件が0件なら同じ参照を返す）', () => {
    const values: MasterFilterValues = { unknownKey: { kind: 'only' } };
    const result = applyMasterFilters(items, [rolesDef], values);
    expect(result).toBe(items);
  });

  it('def と kind が食い違う値は無視する（素通し）', () => {
    const values: MasterFilterValues = { roles: { kind: 'presence', value: 'yes' } };
    const result = applyMasterFilters(items, [rolesDef], values);
    expect(result).toBe(items);
  });
});

describe('setMasterFilterValue', () => {
  it('新しいキーに値をセットする', () => {
    const result = setMasterFilterValue({}, 'roles', { kind: 'multi', ids: ['illustrator'] });
    expect(result).toEqual({ roles: { kind: 'multi', ids: ['illustrator'] } });
  });

  it('元オブジェクトを変更せず新しいオブジェクトを返す', () => {
    const before: MasterFilterValues = { alias: { kind: 'presence', value: 'yes' } };
    const result = setMasterFilterValue(before, 'roles', { kind: 'multi', ids: ['writer'] });
    expect(before).toEqual({ alias: { kind: 'presence', value: 'yes' } });
    expect(result).not.toBe(before);
  });

  it('null を渡すとそのキーを消す', () => {
    const before: MasterFilterValues = {
      alias: { kind: 'presence', value: 'yes' },
      roles: { kind: 'multi', ids: ['writer'] }
    };
    const result = setMasterFilterValue(before, 'roles', null);
    expect(result).toEqual({ alias: { kind: 'presence', value: 'yes' } });
  });

  it('multi で ids が0件になる値を渡すとキーを消す', () => {
    const before: MasterFilterValues = { roles: { kind: 'multi', ids: ['writer'] } };
    const result = setMasterFilterValue(before, 'roles', { kind: 'multi', ids: [] });
    expect(result).toEqual({});
  });

  it('range で min/max 両方 null になる値を渡すとキーを消す', () => {
    const before: MasterFilterValues = { amount: { kind: 'range', min: 100, max: 500 } };
    const result = setMasterFilterValue(before, 'amount', { kind: 'range', min: null, max: null });
    expect(result).toEqual({});
  });

  it('range で片方だけ null なら消さない', () => {
    const result = setMasterFilterValue({}, 'amount', { kind: 'range', min: 100, max: null });
    expect(result).toEqual({ amount: { kind: 'range', min: 100, max: null } });
  });
});

describe('setMasterFilterValue の multi（除外・AND）', () => {
  it('除外だけでもキーを残し、1 件と数える', () => {
    const next = setMasterFilterValue({}, 'roles', {
      kind: 'multi',
      ids: [],
      excludeIds: ['writer']
    });
    expect(next).toEqual({ roles: { kind: 'multi', ids: [], excludeIds: ['writer'] } });
    expect(countActiveFilters(next)).toBe(1);
  });

  it('含む・除外の両方が空ならキーごと消す', () => {
    const before: MasterFilterValues = { roles: { kind: 'multi', ids: ['writer'] } };
    expect(
      setMasterFilterValue(before, 'roles', { kind: 'multi', ids: [], excludeIds: [] })
    ).toEqual({});
  });

  it('候補を選ぶ前に AND へ切り替えた指定は残す', () => {
    expect(setMasterFilterValue({}, 'roles', { kind: 'multi', ids: [], match: 'and' })).toEqual({
      roles: { kind: 'multi', ids: [], match: 'and' }
    });
  });
});

describe('countActiveFilters', () => {
  it('values が空なら0を返す', () => {
    expect(countActiveFilters({})).toBe(0);
  });

  it('キーの数だけ返す', () => {
    const values: MasterFilterValues = {
      roles: { kind: 'multi', ids: ['writer'] },
      alias: { kind: 'presence', value: 'yes' }
    };
    expect(countActiveFilters(values)).toBe(2);
  });
});
