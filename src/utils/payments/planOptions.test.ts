import { describe, expect, it } from 'vitest';
import type {
  CollectedPlanDto,
  PlanCandidateDto
} from '../../../server/helpers/inbox/payments/paymentDtoTypes';
import { SAME_AMOUNT_TAG, SAME_FEE_TAG, buildPlanOptions } from './planOptions';

const plan = (
  id: number,
  name: string,
  amounts: [number, string][] = [],
  archived = false
): PlanCandidateDto => ({
  id,
  name,
  tier: id,
  authorId: 1,
  archived,
  contractAmounts: amounts.map(([amount, currency]) => ({ amount, currency })),
  fee: null,
  currency: null,
  supporting: false
});

const ids = (plans: PlanCandidateDto[], amount: number, currency = 'JPY') =>
  buildPlanOptions(plans, amount, currency).options.map((o) => o.choice.id);

describe('buildPlanOptions', () => {
  it('額と通貨が一致する契約を持つプランを先頭へ（その中・残りは元の並びを保つ）', () => {
    const plans = [
      plan(1, 'A', [[300, 'JPY']]),
      plan(2, 'B', [[500, 'JPY']]),
      plan(3, 'C'),
      plan(4, 'D', [[500, 'JPY']])
    ];
    expect(ids(plans, 500)).toEqual([2, 4, 1, 3]);
  });

  it('同じ額でも通貨が違えば一致しない', () => {
    expect(ids([plan(1, 'A', [[500, 'USD']]), plan(2, 'B', [[500, 'JPY']])], 500)).toEqual([2, 1]);
  });

  it('一致したプランだけにタグ「同じ額の契約あり」を付ける', () => {
    const { options } = buildPlanOptions([plan(1, 'A', [[500, 'JPY']]), plan(2, 'B')], 500, 'JPY');
    expect(options.map((o) => o.tag)).toEqual([SAME_AMOUNT_TAG, null]);
    expect(SAME_AMOUNT_TAG).toBe('同じ額の契約あり');
  });

  it('廃止済みは末尾へ置き、淡く（muted）する。廃止の中でも元の並び', () => {
    const plans = [
      plan(1, 'A', [], true),
      plan(2, 'B', [[500, 'JPY']], true),
      plan(3, 'C'),
      plan(4, 'D', [[500, 'JPY']])
    ];
    const { options } = buildPlanOptions(plans, 500, 'JPY');
    expect(options.map((o) => o.choice.id)).toEqual([4, 3, 1, 2]);
    expect(options.map((o) => o.muted)).toEqual([false, false, true, true]);
  });

  describe('既定のプラン（一致がちょうど 1 つなら、それ以外は null）', () => {
    it.each([
      ['一致が 1 つ', [plan(1, 'A', [[500, 'JPY']]), plan(2, 'B')], 1],
      ['一致が 2 つ', [plan(1, 'A', [[500, 'JPY']]), plan(2, 'B', [[500, 'JPY']])], null],
      ['一致が 0', [plan(1, 'A', [[300, 'JPY']]), plan(2, 'B')], null],
      ['一致が廃止プランだけ', [plan(1, 'A', [[500, 'JPY']], true)], null],
      [
        '廃止の一致 + 現行の一致 1 つ',
        [plan(1, 'A', [[500, 'JPY']], true), plan(2, 'B', [[500, 'JPY']])],
        2
      ],
      ['プランが 1 つで額が違う', [plan(1, 'A', [[300, 'JPY']])], null]
    ] as const)('%s', (_n, plans, expected) => {
      expect(buildPlanOptions([...plans], 500, 'JPY').defaultChoice).toEqual(
        expected === null ? null : { source: 'master', id: expected }
      );
    });
  });

  it('候補 0 件は isEmpty で、既定も null', () => {
    expect(buildPlanOptions([], 500, 'JPY')).toEqual({
      options: [],
      defaultChoice: null,
      aliases: new Map(),
      isEmpty: true
    });
  });

  it('プランがあれば isEmpty ではない', () => {
    expect(buildPlanOptions([plan(1, 'A')], 500, 'JPY').isEmpty).toBe(false);
  });
});

describe('buildPlanOptions: 月額・支援中', () => {
  const feePlan = (
    id: number,
    fee: number | null,
    opts: {
      currency?: string | null;
      supporting?: boolean;
      archived?: boolean;
      contract?: number;
    } = {}
  ): PlanCandidateDto => ({
    ...plan(
      id,
      `P${id}`,
      opts.contract === undefined ? [] : [[opts.contract, 'JPY']],
      opts.archived
    ),
    fee,
    currency: opts.currency === undefined ? (fee === null ? null : 'JPY') : opts.currency,
    supporting: opts.supporting ?? false
  });
  const build = (plans: PlanCandidateDto[]) => buildPlanOptions(plans, 500, 'JPY');

  it('月額と通貨が支払いと同じなら一致（契約が無くても）。通貨が違えば一致しない', () => {
    const { options } = build([feePlan(1, 500, { currency: 'USD' }), feePlan(2, 500)]);
    expect(options.map((o) => o.choice.id)).toEqual([2, 1]);
    expect(options.map((o) => o.tag)).toEqual([SAME_FEE_TAG, null]);
    expect(SAME_FEE_TAG).toBe('月額が同じ');
  });

  it('タグ: 契約だけ = 同じ額の契約あり / 月額だけ = 月額が同じ / 両方 = 月額が同じ', () => {
    const { options } = build([
      feePlan(1, null, { contract: 500 }),
      feePlan(2, 500),
      feePlan(3, 500, { contract: 500 })
    ]);
    expect(options.map((o) => o.tag)).toEqual([SAME_AMOUNT_TAG, SAME_FEE_TAG, SAME_FEE_TAG]);
  });

  it('一致の中では支援中を先に。それ以外の並びは元のまま', () => {
    const plans = [
      feePlan(1, 500),
      feePlan(2, 500, { supporting: true }),
      feePlan(3, 300, { supporting: true }),
      feePlan(4, 300)
    ];
    expect(build(plans).options.map((o) => o.choice.id)).toEqual([2, 1, 3, 4]);
  });

  it('既定: 一致する現行が複数でも、支援中がちょうど 1 つならそれ', () => {
    expect(build([feePlan(1, 500), feePlan(2, 500, { supporting: true })]).defaultChoice).toEqual({
      source: 'master',
      id: 2
    });
  });

  it('既定: 一致が複数で支援中が 0 件・2 件以上なら null', () => {
    expect(build([feePlan(1, 500), feePlan(2, 500)]).defaultChoice).toBeNull();
    expect(
      build([feePlan(1, 500, { supporting: true }), feePlan(2, 500, { supporting: true })])
        .defaultChoice
    ).toBeNull();
  });

  it('既定: 一致が 1 つならそれ。廃止済みは数えない', () => {
    expect(build([feePlan(1, 500), feePlan(2, 300, { supporting: true })]).defaultChoice).toEqual({
      source: 'master',
      id: 1
    });
    expect(build([feePlan(1, 500, { archived: true }), feePlan(2, 500)]).defaultChoice).toEqual({
      source: 'master',
      id: 2
    });
  });
});

describe('buildPlanOptions: サイトのプラン', () => {
  const site = (id: number, name: string, fee: number, o: Partial<CollectedPlanDto> = {}) =>
    ({
      id,
      name,
      fee,
      currency: 'JPY',
      description: null,
      adult: null,
      supporting: false,
      gone: false,
      planId: null,
      imageUrl: null,
      ...o
    }) satisfies CollectedPlanDto;
  const master = (id: number, name: string, fee: number | null, supporting = false) => ({
    ...plan(id, name),
    fee,
    currency: fee === null ? null : 'JPY',
    supporting
  });
  const keys = (r: ReturnType<typeof buildPlanOptions>) => r.options.map((o) => o.key);

  it('マスタの区画の後ろにサイトの区画。サイトは月額一致（支援中が先）→ その他、応答の順', () => {
    const r = buildPlanOptions([master(1, 'M', 300)], 500, 'JPY', [
      site(10, 'A', 300),
      site(11, 'B', 500),
      site(12, 'C', 800),
      site(13, 'D', 500, { supporting: true })
    ]);
    expect(keys(r)).toEqual(['master:1', 'site:13', 'site:11', 'site:10', 'site:12']);
    expect(r.options.map((o) => o.section)).toEqual(['master', 'site', 'site', 'site', 'site']);
    expect(r.options.map((o) => o.tag)).toEqual([null, SAME_FEE_TAG, SAME_FEE_TAG, null, null]);
    expect(r.options[1].fee).toEqual({ amount: 500, currency: 'JPY' });
  });

  it('消えた行・マスタに結ばれた行は出さない（結ばれた行は aliases でマスタへ）', () => {
    const r = buildPlanOptions([master(1, 'M', 300)], 500, 'JPY', [
      site(10, 'gone', 500, { gone: true }),
      site(11, 'linked', 500, { planId: 1 })
    ]);
    expect(keys(r)).toEqual(['master:1']);
    expect(r.aliases.get(11)).toBe(1);
  });

  it('planId が今の候補に無い行（別クリエイターのプランに結ばれた）は出す', () => {
    const r = buildPlanOptions([master(1, 'M', 300)], 500, 'JPY', [
      site(10, 'other', 500, { planId: 99 })
    ]);
    expect(keys(r)).toEqual(['master:1', 'site:10']);
  });

  it('クリエイター確定時、マスタに NFC で同じ名前があるサイトの行は出さず、aliases でマスタへ', () => {
    const r = buildPlanOptions([master(1, '\u30AC\u30FC', 300)], 500, 'JPY', [
      site(10, '\u30AB\u3099\u30FC', 500)
    ]);
    expect(keys(r)).toEqual(['master:1']);
    expect(r.aliases.get(10)).toBe(1);
  });

  it('名前で重なったマスタの月額・支援中はサイトの行の値を優先し、既定の判定にも使う', () => {
    const r = buildPlanOptions([master(1, 'S', 300), master(2, 'T', 500)], 500, 'JPY', [
      site(10, 'S', 500, { supporting: true })
    ]);
    const o1 = r.options.find((o) => o.key === 'master:1');
    expect(o1?.fee).toEqual({ amount: 500, currency: 'JPY' });
    expect(o1?.tag).toBe(SAME_FEE_TAG);
    // 一致 = 1 と 2、支援中は 1 だけ
    expect(r.defaultChoice).toEqual({ source: 'master', id: 1 });
    expect(keys(r)[0]).toBe('master:1');
  });

  it('クリエイター未確定ではマスタの区画を出さず、名前の重なりも掛けない。マスタの一致は既定に入らない', () => {
    const r = buildPlanOptions(
      [master(1, 'S', 500)],
      500,
      'JPY',
      [site(10, 'S', 500), site(11, 'X', 300)],
      false
    );
    expect(keys(r)).toEqual(['site:10', 'site:11']);
    expect(r.defaultChoice).toEqual({ source: 'site', id: 10 });
    expect(r.aliases.size).toBe(0);
    expect(buildPlanOptions([master(1, 'S', 500)], 500, 'JPY', [], false)).toMatchObject({
      options: [],
      defaultChoice: null,
      isEmpty: true
    });
  });

  it('既定は区画をまたいで数える', () => {
    const m = [master(1, 'M', 500)];
    // マスタ 1 + サイト 1 = 2 件 → 支援中なし → null
    expect(buildPlanOptions(m, 500, 'JPY', [site(10, 'A', 500)]).defaultChoice).toBeNull();
    // 支援中がちょうど 1 つ（サイト側）
    expect(
      buildPlanOptions(m, 500, 'JPY', [site(10, 'A', 500, { supporting: true })]).defaultChoice
    ).toEqual({ source: 'site', id: 10 });
    // マスタが不一致、サイトが 1 つ
    expect(
      buildPlanOptions([master(1, 'M', 300)], 500, 'JPY', [site(10, 'A', 500)]).defaultChoice
    ).toEqual({ source: 'site', id: 10 });
    // 支援中が 2 つ
    expect(
      buildPlanOptions([master(1, 'M', 500, true)], 500, 'JPY', [
        site(10, 'A', 500, { supporting: true })
      ]).defaultChoice
    ).toBeNull();
  });

  it('マスタが無くてもサイトの行があれば isEmpty ではない', () => {
    expect(buildPlanOptions([], 500, 'JPY', [site(10, 'A', 500)]).isEmpty).toBe(false);
  });
});
