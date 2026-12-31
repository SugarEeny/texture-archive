import { describe, expect, it } from 'vitest';
import { buildFilterChips, buildSelectedChips, mergeSelectedOptions } from './masterFilterLabels';
import type { MasterFilterDef, MasterFilterValues } from './types';

/** テスト用の最小フィクスチャ型。判定ロジックには使わないので item 側は空でよい */
interface Item {
  id: string;
}

const aliasDef: MasterFilterDef<Item> = {
  kind: 'presence',
  key: 'alias',
  label: '別名',
  has: () => false
};

const onlyUsedDef: MasterFilterDef<Item> = {
  kind: 'only',
  key: 'onlyUsed',
  label: '未使用のみ',
  test: () => true
};

const cycleDef: MasterFilterDef<Item> = {
  kind: 'choice',
  key: 'cycle',
  label: '周期',
  options: [
    { id: 'monthly', label: '月額' },
    { id: 'yearly', label: '年額' }
  ],
  valueOf: () => null
};

const amountDef: MasterFilterDef<Item> = {
  kind: 'range',
  key: 'amount',
  label: '金額',
  unit: '円',
  valueOf: () => null,
  formatValue: (n) => `¥${n.toLocaleString('ja-JP')}`
};

const roleOptions = [
  { id: 'illustrator', label: 'イラスト' },
  { id: 'voice', label: '声優' }
];

function buildRolesDef(labelsReady?: boolean) {
  return {
    kind: 'multi' as const,
    key: 'roles',
    label: '役割',
    options: roleOptions,
    resolveLabel: (id: string) => roleOptions.find((option) => option.id === id)?.label ?? null,
    valuesOf: () => [] as readonly string[],
    labelsReady
  };
}

describe('buildFilterChips', () => {
  it('presence: yes は "◯◯あり" を返す', () => {
    const values: MasterFilterValues = { alias: { kind: 'presence', value: 'yes' } };
    const chips = buildFilterChips([aliasDef], values);
    expect(chips).toEqual([{ key: 'alias', label: '別名あり' }]);
  });

  it('presence: no は "◯◯なし" を返す', () => {
    const values: MasterFilterValues = { alias: { kind: 'presence', value: 'no' } };
    const chips = buildFilterChips([aliasDef], values);
    expect(chips).toEqual([{ key: 'alias', label: '別名なし' }]);
  });

  it('only: def.label をそのまま返す', () => {
    const values: MasterFilterValues = { onlyUsed: { kind: 'only' } };
    const chips = buildFilterChips([onlyUsedDef], values);
    expect(chips).toEqual([{ key: 'onlyUsed', label: '未使用のみ' }]);
  });

  it('choice: options から引いたラベルを "label: option" 形式で返す', () => {
    const values: MasterFilterValues = { cycle: { kind: 'choice', value: 'monthly' } };
    const chips = buildFilterChips([cycleDef], values);
    expect(chips).toEqual([{ key: 'cycle', label: '周期: 月額' }]);
  });

  it('choice: options に無い値はそのまま値を出す', () => {
    const values: MasterFilterValues = { cycle: { kind: 'choice', value: 'weekly' } };
    const chips = buildFilterChips([cycleDef], values);
    expect(chips).toEqual([{ key: 'cycle', label: '周期: weekly' }]);
  });

  it('range: min/max 両方あれば "min〜max" を返す（formatValue 適用）', () => {
    const values: MasterFilterValues = { amount: { kind: 'range', min: 500, max: 2000 } };
    const chips = buildFilterChips([amountDef], values);
    expect(chips).toEqual([{ key: 'amount', label: '金額: ¥500〜¥2,000' }]);
  });

  it('range: min のみなら "min〜" を返す', () => {
    const values: MasterFilterValues = { amount: { kind: 'range', min: 500, max: null } };
    const chips = buildFilterChips([amountDef], values);
    expect(chips).toEqual([{ key: 'amount', label: '金額: ¥500〜' }]);
  });

  it('range: max のみなら "〜max" を返す', () => {
    const values: MasterFilterValues = { amount: { kind: 'range', min: null, max: 2000 } };
    const chips = buildFilterChips([amountDef], values);
    expect(chips).toEqual([{ key: 'amount', label: '金額: 〜¥2,000' }]);
  });

  it('range: formatValue が無ければ既定で "値+unit" を使う', () => {
    const plainDef: MasterFilterDef<Item> = {
      kind: 'range',
      key: 'usage',
      label: '使用数',
      unit: '回',
      valueOf: () => null
    };
    const values: MasterFilterValues = { usage: { kind: 'range', min: 1, max: null } };
    const chips = buildFilterChips([plainDef], values);
    expect(chips).toEqual([{ key: 'usage', label: '使用数: 1回〜' }]);
  });

  it('multi: 各 id のラベルを "・" で連結する（values の ids の順）', () => {
    const values: MasterFilterValues = {
      roles: { kind: 'multi', ids: ['illustrator', 'voice'] }
    };
    const chips = buildFilterChips([buildRolesDef()], values);
    expect(chips).toEqual([{ key: 'roles', label: '役割: イラスト・声優' }]);
  });

  it('multi: 引けない id は "削除済み(#id)" にする', () => {
    const values: MasterFilterValues = { roles: { kind: 'multi', ids: ['ghost'] } };
    const chips = buildFilterChips([buildRolesDef()], values);
    expect(chips).toEqual([{ key: 'roles', label: '役割: 削除済み(#ghost)' }]);
  });

  it('multi: labelsReady=false の間は引けない id を "…" にする（削除済み扱いしない）', () => {
    const values: MasterFilterValues = { roles: { kind: 'multi', ids: ['ghost'] } };
    const chips = buildFilterChips([buildRolesDef(false)], values);
    expect(chips).toEqual([{ key: 'roles', label: '役割: …' }]);
  });

  it('multi: 除外は「◯◯ 除外」の別のチップに分ける', () => {
    const values: MasterFilterValues = {
      roles: { kind: 'multi', ids: ['illustrator'], excludeIds: ['voice'] }
    };
    expect(buildFilterChips([buildRolesDef()], values)).toEqual([
      { key: 'roles', label: '役割: イラスト' },
      { key: 'roles', label: '役割 除外: 声優', exclude: true }
    ]);
  });

  it('multi: 除外だけなら除外のチップだけを出す', () => {
    const values: MasterFilterValues = {
      roles: { kind: 'multi', ids: [], excludeIds: ['illustrator', 'voice'] }
    };
    expect(buildFilterChips([buildRolesDef()], values)).toEqual([
      { key: 'roles', label: '役割 除外: イラスト・声優', exclude: true }
    ]);
  });

  it('multi: AND は「かつ」でつなぐ。選ぶ前の AND だけではチップを出さない', () => {
    const both: MasterFilterValues = {
      roles: { kind: 'multi', ids: ['illustrator', 'voice'], match: 'and' }
    };
    expect(buildFilterChips([buildRolesDef()], both)).toEqual([
      { key: 'roles', label: '役割: イラスト かつ 声優' }
    ]);
    const none: MasterFilterValues = { roles: { kind: 'multi', ids: [], match: 'and' } };
    expect(buildFilterChips([buildRolesDef()], none)).toEqual([]);
  });

  it('def の無いキー・kind の食い違う値はチップを出さない', () => {
    const values: MasterFilterValues = {
      unknownKey: { kind: 'only' },
      alias: { kind: 'choice', value: 'x' }
    };
    const chips = buildFilterChips([aliasDef], values);
    expect(chips).toEqual([]);
  });
});

describe('mergeSelectedOptions', () => {
  it('候補の順のまま options をそのまま返す（未選択でも missing: false）', () => {
    const result = mergeSelectedOptions(buildRolesDef(), []);
    expect(result).toEqual([
      { id: 'illustrator', label: 'イラスト', missing: false },
      { id: 'voice', label: '声優', missing: false }
    ]);
  });

  it('候補に無い選択中 id は末尾に付き、resolveLabel で解決する', () => {
    const result = mergeSelectedOptions(buildRolesDef(), ['voice', 'editor']);
    expect(result).toEqual([
      { id: 'illustrator', label: 'イラスト', missing: false },
      { id: 'voice', label: '声優', missing: false },
      { id: 'editor', label: '削除済み(#editor)', missing: true }
    ]);
  });

  it('labelsReady=false の間は候補に無い選択中 id を "…"・missing: false にする', () => {
    const result = mergeSelectedOptions(buildRolesDef(false), ['editor']);
    expect(result).toEqual([
      { id: 'illustrator', label: 'イラスト', missing: false },
      { id: 'voice', label: '声優', missing: false },
      { id: 'editor', label: '…', missing: false }
    ]);
  });
});

describe('buildSelectedChips', () => {
  const defs = [buildRolesDef(true), onlyUsedDef, amountDef];

  it('multi は候補ごとに 1 件。含む・除外・削除済みを色で分け、外し方を持つ', () => {
    const chips = buildSelectedChips(defs, {
      roles: { kind: 'multi', ids: ['illustrator', 'gone'], excludeIds: ['voice'], match: 'and' }
    });
    expect(chips.map((c) => [c.label, c.tone, c.option])).toEqual([
      ['役割: イラスト', 'default', { id: 'illustrator', mode: 'include' }],
      ['役割: 削除済み(#gone)', 'missing', { id: 'gone', mode: 'include' }],
      ['役割 除外: 声優', 'exclude', { id: 'voice', mode: 'exclude' }]
    ]);
    expect(new Set(chips.map((c) => c.key)).size).toBe(3);
  });

  it('multi 以外は条件ごとに 1 件で、候補を持たない', () => {
    const chips = buildSelectedChips(defs, {
      onlyUsed: { kind: 'only' },
      amount: { kind: 'range', min: 1000, max: null }
    });
    expect(chips.map((c) => [c.filterKey, c.label, c.option])).toEqual([
      ['onlyUsed', '未使用のみ', undefined],
      ['amount', '金額: ¥1,000〜', undefined]
    ]);
  });

  it('AND へ切り替えただけの条件は出さない', () => {
    expect(buildSelectedChips(defs, { roles: { kind: 'multi', ids: [], match: 'and' } })).toEqual(
      []
    );
  });
});
