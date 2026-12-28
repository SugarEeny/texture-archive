// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { COLLECTED_LIMITS } from '../collectedSchema';
import { PLAN_LIMITS, plansEnvelopeSchema } from './plansSchema';

/** 最小限の有効なプラン 1 件（実在のサービス名は書かない） */
function plan(over: Record<string, unknown> = {}) {
  return { externalId: 'plan-1', name: 'スタンダード', fee: 500, currency: 'JPY', ...over };
}

function body(over: Record<string, unknown> = {}) {
  return {
    platform: 'example-store',
    creator: { externalId: 'creator-1', name: '支払先A' },
    plans: [plan()],
    ...over
  };
}

function messages(input: unknown): string[] {
  const r = plansEnvelopeSchema.safeParse(input);
  return r.success ? [] : r.error.issues.map((i) => i.message);
}

describe('plansEnvelopeSchema 正常系', () => {
  it('最小限の本文を受理する', () => {
    const parsed = plansEnvelopeSchema.parse(body());
    expect(parsed.creator).toEqual({ externalId: 'creator-1', name: '支払先A' });
    expect(parsed.plans[0]).toMatchObject({ externalId: 'plan-1', fee: 500, currency: 'JPY' });
  });

  it('任意項目（description / adult / supporting / image）を持てる', () => {
    const parsed = plansEnvelopeSchema.parse(
      body({
        plans: [plan({ description: '  説明  ', adult: false, supporting: true, image: 'AAAA' })]
      })
    );
    expect(parsed.plans[0]).toMatchObject({
      description: '説明',
      adult: false,
      supporting: true,
      image: 'AAAA'
    });
  });

  it('fee は 0 を許し、通貨は大文字へ寄せる', () => {
    const parsed = plansEnvelopeSchema.parse(body({ plans: [plan({ fee: 0, currency: 'jpy' })] }));
    expect(parsed.plans[0]).toMatchObject({ fee: 0, currency: 'JPY' });
  });

  it('名前と ID は trim + NFC に正規化する', () => {
    const nfd = 'ガ'.normalize('NFD');
    expect(nfd).not.toBe('ガ');
    const parsed = plansEnvelopeSchema.parse(
      body({ plans: [plan({ name: ` ${nfd} `, externalId: ` ${nfd}1 ` })] })
    );
    expect(parsed.plans[0].name).toBe('ガ');
    expect(parsed.plans[0].externalId).toBe('ガ1');
  });

  it('supporting が複数あっても 400 にしない', () => {
    const plans = [plan({ supporting: true }), plan({ externalId: 'p2', supporting: true })];
    expect(plansEnvelopeSchema.safeParse(body({ plans })).success).toBe(true);
  });

  it('最大件数ちょうどを受理する', () => {
    const plans = Array.from({ length: PLAN_LIMITS.plans }, (_, i) =>
      plan({ externalId: `p${i}` })
    );
    expect(plansEnvelopeSchema.safeParse(body({ plans })).success).toBe(true);
  });
});

describe('plansEnvelopeSchema 異常系', () => {
  it('plans が空なら弾く（読み取り失敗で全部廃止する事故を防ぐ）', () => {
    expect(plansEnvelopeSchema.safeParse(body({ plans: [] })).success).toBe(false);
  });

  it('plans が上限を超えたら弾く', () => {
    const plans = Array.from({ length: PLAN_LIMITS.plans + 1 }, (_, i) =>
      plan({ externalId: `p${i}` })
    );
    expect(plansEnvelopeSchema.safeParse(body({ plans })).success).toBe(false);
  });

  it('正規化後の externalId が重複したら弾く（path は plans[i].externalId）', () => {
    const nfd = 'ガ'.normalize('NFD');
    const r = plansEnvelopeSchema.safeParse(
      body({ plans: [plan({ externalId: 'ガ' }), plan({ externalId: nfd })] })
    );
    expect(r.success).toBe(false);
    if (!r.success) expect(r.error.issues[0].path).toEqual(['plans', 1, 'externalId']);
  });

  it.each([
    ['fee が負', { fee: -1 }],
    ['fee が小数', { fee: 1.5 }],
    ['fee が文字列', { fee: '500' }],
    ['currency が記号', { currency: '¥' }],
    ['name が空', { name: '  ' }],
    ['description が長すぎる', { description: 'あ'.repeat(PLAN_LIMITS.description + 1) }],
    ['adult が真偽値でない', { adult: 'yes' }],
    ['image が長すぎる', { image: 'A'.repeat(COLLECTED_LIMITS.thumbnailBase64 + 1) }],
    ['未知キー', { extra: 1 }]
  ])('%s は弾く', (_label, over) => {
    expect(messages(body({ plans: [plan(over)] })).length).toBeGreaterThan(0);
  });

  it.each([
    [3.5, 'USD', true],
    [3.555, 'USD', false],
    [500.5, 'JPY', false],
    [500, 'JPY', true]
  ])('fee %s %s の桁数: 受理=%s', (fee, currency, accepted) => {
    const m = messages(body({ plans: [plan({ fee, currency })] }));
    expect(m.length === 0).toBe(accepted);
    if (!accepted) expect(m[0]).toContain(`plans[].fee は ${currency} では`);
  });

  it('封筒・creator の未知キーと欠落を弾く', () => {
    expect(messages(body({ unknown: 1 })).length).toBeGreaterThan(0);
    expect(messages(body({ creator: { externalId: 'c' } })).length).toBeGreaterThan(0);
    expect(
      messages(body({ creator: { externalId: 'c', name: 'n', x: 1 } })).length
    ).toBeGreaterThan(0);
    const { platform: _p, ...noPlatform } = body();
    expect(messages(noPlatform).length).toBeGreaterThan(0);
  });
});

describe('plansEnvelopeSchema platformType', () => {
  it('省略できる（更新前の拡張を弾かない）', () => {
    expect(plansEnvelopeSchema.safeParse(body()).success).toBe(true);
  });

  it.each(['purchase', 'subscription', 'social_media'])('%s を受理する', (platformType) => {
    expect(plansEnvelopeSchema.parse(body({ platformType })).platformType).toBe(platformType);
  });

  it('表に無い値・文字列以外は拒否する', () => {
    expect(messages(body({ platformType: 'shop' }))).toHaveLength(1);
    expect(messages(body({ platformType: 1 })).length).toBeGreaterThan(0);
  });
});
