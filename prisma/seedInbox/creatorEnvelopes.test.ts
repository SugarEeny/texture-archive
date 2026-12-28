// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { creatorProfileEnvelopeSchema } from '../../server/helpers/inbox/creatorProfiles/creatorProfilesSchema';
import { paymentsEnvelopeSchema } from '../../server/helpers/inbox/payments/paymentsSchema';
import { plansEnvelopeSchema } from '../../server/helpers/inbox/plans/plansSchema';
import { buildCreatorEnvelopes } from './creatorEnvelopes';
import { SEED_SUBSCRIPTIONS } from './seedInboxNames';

const BASE = new Date('2026-11-04T03:00:00.000Z');
const env = buildCreatorEnvelopes(BASE);

describe('buildCreatorEnvelopes', () => {
  it('全ての封筒がそれぞれのスキーマを通る', () => {
    for (const e of env.payments) {
      const r = paymentsEnvelopeSchema.safeParse(e);
      expect(r.success, JSON.stringify(r.error?.issues)).toBe(true);
    }
    for (const e of env.plans) {
      const r = plansEnvelopeSchema.safeParse(e);
      expect(r.success, JSON.stringify(r.error?.issues)).toBe(true);
    }
    for (const e of env.profiles) {
      const r = creatorProfileEnvelopeSchema.safeParse(e);
      expect(r.success, JSON.stringify(r.error?.issues)).toBe(true);
    }
  });

  it('同じ基準日なら同じ結果、別の月なら決済日が変わる', () => {
    expect(buildCreatorEnvelopes(new Date(BASE))).toEqual(env);
    expect(buildCreatorEnvelopes(new Date('2027-03-04T00:00:00.000Z')).payments).not.toEqual(
      env.payments
    );
  });

  it('全ての封筒に platformType: subscription が付く', () => {
    for (const e of [...env.payments, ...env.plans, ...env.profiles]) {
      expect(e.platformType).toBe('subscription');
    }
  });

  it('決済はサブスク 2〜3 サイト・支払先 4〜6 人', () => {
    expect(env.payments.length).toBeGreaterThanOrEqual(2);
    expect(env.payments.length).toBeLessThanOrEqual(3);
    const known = new Set<string>(SEED_SUBSCRIPTIONS);
    for (const p of env.payments) expect(known.has(p.platform)).toBe(true);
    expect(env.payees.length).toBeGreaterThanOrEqual(4);
    expect(env.payees.length).toBeLessThanOrEqual(6);
  });

  it('支払先のうち一部だけが Creator への対応付けの対象', () => {
    const mapped = env.payees.filter((p) => p.mapToCreatorName);
    expect(mapped.length).toBeGreaterThan(0);
    expect(mapped.length).toBeLessThan(env.payees.length);
  });

  it('決済の payee は全員 payees に載っていて、各自 3 か月以上ぶんある', () => {
    const keys = new Set(env.payees.map((p) => `${p.platform}/${p.externalId}`));
    const count = new Map<string, number>();
    for (const e of env.payments) {
      for (const p of e.payments) {
        const k = `${e.platform}/${p.payee.externalId}`;
        expect(keys.has(k)).toBe(true);
        count.set(k, (count.get(k) ?? 0) + 1);
      }
    }
    expect(count.size).toBe(env.payees.length);
    for (const n of count.values()) expect(n).toBeGreaterThanOrEqual(3);
  });

  it('決済は連続・額の変更・月の空き・同月 2 回の各形を含む', () => {
    const byPayee = (id: string) =>
      env.payments.flatMap((e) => e.payments).filter((p) => p.payee.externalId === id);
    expect(new Set(byPayee('u-1002').map((p) => p.amount)).size).toBe(2);
    const months = (id: string) => byPayee(id).map((p) => p.paidAt.slice(0, 7));
    expect(new Set(months('u-2002')).size).toBeLessThan(months('u-2002').length);
    const m = months('u-2001');
    expect(m.length).toBeGreaterThan(0);
    // 2026-11 基準で 5 か月前〜 1 か月前のうち 3 か月前が欠ける
    expect(m).not.toContain('2026-08');
  });

  it('プランは支払先ごとに 2〜4 件で、支払額と同額のプランを含む', () => {
    expect(env.plans.length).toBe(env.payees.length);
    for (const plan of env.plans) {
      expect(plan.plans.length).toBeGreaterThanOrEqual(2);
      expect(plan.plans.length).toBeLessThanOrEqual(4);
      const payee = env.payees.find((p) => p.externalId === plan.creator.externalId);
      expect(plan.plans.some((p) => p.fee === payee?.monthlyFee)).toBe(true);
    }
  });

  it('USD の支払先が 1 人いて、プラン・決済とも USD の主単位（小数のプランを含む）', () => {
    const usd = env.payees.filter((p) => p.currency === 'USD');
    expect(usd).toHaveLength(1);
    const id = usd[0].externalId;
    const plans = env.plans.find((e) => e.creator.externalId === id)?.plans ?? [];
    expect(plans.map((p) => [p.fee, p.currency])).toEqual([
      [0, 'USD'],
      [3.5, 'USD'],
      [7, 'USD'],
      [22, 'USD']
    ]);
    const pays = env.payments.flatMap((e) => e.payments).filter((p) => p.payee.externalId === id);
    expect(pays.length).toBeGreaterThanOrEqual(3);
    expect(pays.every((p) => p.amount === 7 && p.currency === 'USD')).toBe(true);
  });

  it('USD 以外の支払先の封筒は JPY のまま', () => {
    const jpy = new Set(env.payees.filter((p) => p.currency === 'JPY').map((p) => p.externalId));
    const plans = env.plans.filter((e) => jpy.has(e.creator.externalId)).flatMap((e) => e.plans);
    const pays = env.payments.flatMap((e) => e.payments).filter((p) => jpy.has(p.payee.externalId));
    expect([...plans, ...pays].every((x) => x.currency === 'JPY')).toBe(true);
  });

  it('プロフィールは説明・リンクの有無がばらけ、画像は入っていない', () => {
    const cs = env.profiles.map((p) => p.creator);
    expect(cs.some((c) => c.description)).toBe(true);
    expect(cs.some((c) => !c.description)).toBe(true);
    expect(cs.some((c) => (c.links?.length ?? 0) > 0)).toBe(true);
    expect(cs.every((c) => c.icon === undefined && c.cover === undefined)).toBe(true);
    expect(env.plans.every((p) => p.plans.every((x) => x.image === undefined))).toBe(true);
  });
});
