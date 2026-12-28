// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { planReflection, type ReflectionPlan, type ReflectionRow } from './planReflection';

const GONE = new Date('2026-09-20T00:00:00Z');
const ARCHIVED = new Date('2026-08-01T00:00:00Z');

function row(id: number, over: Partial<ReflectionRow> = {}): ReflectionRow {
  return {
    id,
    platformId: 1,
    planExternalId: `ext-${id}`,
    name: `サイト${id}`,
    fee: 500,
    currency: 'JPY',
    position: id - 1,
    goneAt: null,
    planId: null,
    description: null,
    ...over
  };
}

function plan(id: number, over: Partial<ReflectionPlan> = {}): ReflectionPlan {
  return {
    id,
    name: `プラン${id}`,
    fee: 500,
    currency: 'JPY',
    tier: 1,
    archivedAt: null,
    description: null,
    collectedPlanRowId: null,
    ...over
  };
}

describe('planReflection: 結ぶ・作る', () => {
  it('結ばれていない行は、名前が合う他の行に結ばれていないプランへ結ぶ', () => {
    const r = planReflection([row(1, { name: '既存' })], [plan(10, { name: '既存', tier: 1 })]);
    expect(r.binds).toEqual([{ rowId: 1, planId: 10 }]);
    expect(r.creates).toEqual([]);
    expect(r.conflicts).toEqual([]);
  });

  it('名前が無ければ作る。tier は月額の順位', () => {
    const r = planReflection([row(1, { fee: 300 }), row(2, { fee: 900 })], []);
    expect(r.creates).toEqual([
      {
        rowId: 1,
        name: 'サイト1',
        fee: 300,
        currency: 'JPY',
        tier: 2,
        archivedAt: null,
        description: null
      },
      {
        rowId: 2,
        name: 'サイト2',
        fee: 900,
        currency: 'JPY',
        tier: 1,
        archivedAt: null,
        description: null
      }
    ]);
  });

  it('別の行に結ばれているプランへは結ばず、名前が衝突するので作れない行は conflicts へ', () => {
    const r = planReflection(
      [row(1, { name: 'A', planId: 10 }), row(2, { name: 'A', planExternalId: 'x2' })],
      [plan(10, { name: 'A', collectedPlanRowId: 1 })]
    );
    expect(r.binds).toEqual([]);
    expect(r.creates).toEqual([]);
    expect(r.conflicts).toEqual([{ rowId: 2, externalId: 'x2', name: 'A' }]);
  });

  it('結んだプランの作者が別人に変わった行（プランが一覧に無い）は、外して結び直す', () => {
    const r = planReflection([row(1, { name: '既存', planId: 99 })], [plan(10, { name: '既存' })]);
    expect(r.unbindRowIds).toEqual([1]);
    expect(r.binds).toEqual([{ rowId: 1, planId: 10 }]);
  });

  it('一度も結ばれずに消えた行も、廃止済みのプランとして作る。tier は有効数 + 1 から', () => {
    const r = planReflection(
      [
        row(1, { fee: 800 }),
        row(2, { goneAt: GONE, planExternalId: 'g1' }),
        row(3, { goneAt: GONE, planExternalId: 'g2' })
      ],
      []
    );
    const byRow = new Map(r.creates.map((c) => [c.rowId, c]));
    expect(byRow.get(1)).toMatchObject({ tier: 1, archivedAt: null });
    expect(byRow.get(2)).toMatchObject({ tier: 2, archivedAt: GONE });
    expect(byRow.get(3)).toMatchObject({ tier: 3, archivedAt: GONE });
  });
});

describe('planReflection: 上書き', () => {
  it('結んだプランの name・fee・currency をサイトに合わせる（fee が null でも）', () => {
    const r = planReflection(
      [row(1, { planId: 10, name: '新名', fee: 700, currency: 'USD' })],
      [plan(10, { name: '旧名', fee: null, currency: null, collectedPlanRowId: 1 })]
    );
    expect(r.updates).toEqual([{ planId: 10, data: { name: '新名', fee: 700, currency: 'USD' } }]);
    expect(r.counts.updated).toBe(1);
  });

  it('改名先が同じ作者の別プランと衝突するなら名前だけ見送る（他は上書きする）', () => {
    const r = planReflection(
      [row(1, { planId: 10, name: '取られた名', fee: 900 })],
      [plan(10, { name: '旧名', collectedPlanRowId: 1 }), plan(11, { name: '取られた名', tier: 5 })]
    );
    expect(r.renameSkipped).toEqual([{ externalId: 'ext-1', name: '取られた名' }]);
    expect(r.updates).toEqual([{ planId: 10, data: { fee: 900 } }]);
  });

  it('今回の改名で取った名前も衝突に数える。A⇔B の入れ替えは両方見送る', () => {
    const swap = planReflection(
      [row(1, { planId: 10, name: 'B' }), row(2, { planId: 11, name: 'A' })],
      [
        plan(10, { name: 'A', collectedPlanRowId: 1 }),
        plan(11, { name: 'B', collectedPlanRowId: 2, tier: 2 })
      ]
    );
    expect(swap.renameSkipped).toHaveLength(2);
    expect(swap.updates).toEqual([]);

    const taken = planReflection(
      [row(1, { planId: 10, name: 'N' }), row(2, { planId: 11, name: 'N' })],
      [
        plan(10, { name: 'A', collectedPlanRowId: 1 }),
        plan(11, { name: 'B', collectedPlanRowId: 2, tier: 2 })
      ]
    );
    expect(taken.updates).toEqual([{ planId: 10, data: { name: 'N' } }]);
    expect(taken.renameSkipped).toEqual([{ externalId: 'ext-2', name: 'N' }]);
  });

  it('改名で空いた名前は、新しく作るプランが取れる', () => {
    const r = planReflection(
      [row(1, { planId: 10, name: 'B' }), row(2, { name: 'A' })],
      [plan(10, { name: 'A', collectedPlanRowId: 1 })]
    );
    expect(r.updates).toContainEqual({ planId: 10, data: { name: 'B' } });
    expect(r.creates[0]).toMatchObject({ rowId: 2, name: 'A' });
    expect(r.conflicts).toEqual([]);
  });
});

describe('planReflection: 廃止', () => {
  it('goneAt がある行のプランは archivedAt を入れる。既にあれば元の時刻のまま', () => {
    const r = planReflection(
      [row(1, { planId: 10, goneAt: GONE }), row(2, { planId: 11, goneAt: GONE })],
      [
        plan(10, { name: 'サイト1', collectedPlanRowId: 1 }),
        plan(11, { name: 'サイト2', collectedPlanRowId: 2, archivedAt: ARCHIVED, tier: 9 })
      ]
    );
    expect(r.updates).toEqual([{ planId: 10, data: { archivedAt: GONE } }]);
  });

  it('再び現れた行のプランは廃止を外し、順位を振る（人の手の廃止も戻す）', () => {
    const r = planReflection(
      [row(1, { planId: 10 })],
      [plan(10, { name: 'サイト1', collectedPlanRowId: 1, archivedAt: ARCHIVED, tier: 4 })]
    );
    expect(r.updates).toEqual([{ planId: 10, data: { archivedAt: null, tier: 1 } }]);
  });
});

describe('planReflection: 順位', () => {
  it('同額は position → platformId → 行 id。廃止された結んだプランの tier は触らない', () => {
    const r = planReflection(
      [
        row(1, { planId: 10, fee: 500, position: 1 }),
        row(2, { planId: 11, fee: 500, position: 0 }),
        row(3, { planId: 12, fee: 2000, goneAt: GONE })
      ],
      [
        plan(10, { name: 'サイト1', collectedPlanRowId: 1, tier: 1 }),
        plan(11, { name: 'サイト2', collectedPlanRowId: 2, tier: 2 }),
        plan(12, {
          name: 'サイト3',
          fee: 2000,
          collectedPlanRowId: 3,
          tier: 7,
          archivedAt: ARCHIVED
        })
      ]
    );
    expect(r.updates).toEqual([
      { planId: 10, data: { tier: 2 } },
      { planId: 11, data: { tier: 1 } }
    ]);
  });

  it('手で作った結ばれていないプランの tier は触らない', () => {
    const r = planReflection(
      [row(1, { planId: 10, fee: 500 })],
      [
        plan(10, { name: 'サイト1', collectedPlanRowId: 1, tier: 1 }),
        plan(20, { name: '手', tier: 1 })
      ]
    );
    expect(r.updates).toEqual([]);
  });
});

describe('planReflection: 説明文', () => {
  it('作成に載る。null と空白だけは null', () => {
    const r = planReflection(
      [
        row(1, { description: '  説明  ' }),
        row(2, { description: '   ' }),
        row(3, { description: null })
      ],
      []
    );
    expect(r.creates.map((c) => c.description)).toEqual(['説明', null, null]);
  });

  it('プランと違えば trim した値で上書きする', () => {
    const r = planReflection(
      [row(1, { planId: 10, name: 'P', description: ' 新 ' })],
      [plan(10, { name: 'P', description: '旧', collectedPlanRowId: 1 })]
    );
    expect(r.updates).toEqual([{ planId: 10, data: { description: '新' } }]);
  });

  it('受け皿が null（不明）なら触らない', () => {
    const r = planReflection(
      [row(1, { planId: 10, name: 'P', description: null })],
      [plan(10, { name: 'P', description: '手書き', collectedPlanRowId: 1 })]
    );
    expect(r.updates).toEqual([]);
  });

  it('受け皿が空なら「サイトに説明が無い」として null で上書きする', () => {
    const r = planReflection(
      [row(1, { planId: 10, name: 'P', description: '  ' })],
      [plan(10, { name: 'P', description: '旧', collectedPlanRowId: 1 })]
    );
    expect(r.updates).toEqual([{ planId: 10, data: { description: null } }]);
  });

  it('同じなら操作を出さない（空 → null も反映済み）', () => {
    const r = planReflection(
      [
        row(1, { planId: 10, name: 'P1', description: '同じ' }),
        row(2, { planId: 11, name: 'P2', description: '' })
      ],
      [
        plan(10, { name: 'P1', description: '同じ', collectedPlanRowId: 1, tier: 1 }),
        plan(11, { name: 'P2', description: null, collectedPlanRowId: 2, tier: 2 })
      ]
    );
    expect(r.updates).toEqual([]);
  });

  it('改名が見送られても説明文は上書きする', () => {
    const r = planReflection(
      [row(1, { planId: 10, name: '取られた名', description: '新' })],
      [plan(10, { name: '旧名', collectedPlanRowId: 1 }), plan(11, { name: '取られた名', tier: 5 })]
    );
    expect(r.renameSkipped).toHaveLength(1);
    expect(r.updates).toEqual([{ planId: 10, data: { description: '新' } }]);
  });
});

describe('planReflection: 冪等', () => {
  it('反映済みの状態に同じ入力を渡すと操作が 1 つも出ない', () => {
    const r = planReflection(
      [
        row(1, { planId: 10, fee: 900 }),
        row(2, { planId: 11, fee: 300, goneAt: GONE }),
        row(3, { planId: 12, fee: 500 })
      ],
      [
        plan(10, { name: 'サイト1', fee: 900, collectedPlanRowId: 1, tier: 1 }),
        plan(11, { name: 'サイト2', fee: 300, collectedPlanRowId: 2, tier: 3, archivedAt: GONE }),
        plan(12, { name: 'サイト3', fee: 500, collectedPlanRowId: 3, tier: 2 })
      ]
    );
    expect(r).toMatchObject({
      unbindRowIds: [],
      creates: [],
      binds: [],
      updates: [],
      renameSkipped: [],
      conflicts: [],
      counts: { created: 0, updated: 0, bound: 0 }
    });
  });

  it('作った直後の状態を渡し直すと操作が出ない（結果の写し）', () => {
    const rows = [row(1, { fee: 800 }), row(2, { goneAt: GONE, planExternalId: 'g' })];
    const first = planReflection(rows, []);
    const plans = first.creates.map((c) =>
      plan(100 + c.rowId, {
        name: c.name,
        fee: c.fee,
        currency: c.currency,
        tier: c.tier,
        archivedAt: c.archivedAt,
        description: c.description,
        collectedPlanRowId: c.rowId
      })
    );
    const bound = rows.map((x) => ({ ...x, planId: 100 + x.id }));
    const second = planReflection(bound, plans);
    expect(second.creates).toEqual([]);
    expect(second.updates).toEqual([]);
    expect(second.binds).toEqual([]);
  });
});
