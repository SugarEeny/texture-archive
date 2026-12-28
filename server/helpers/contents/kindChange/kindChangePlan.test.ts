// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { HttpError } from '../../HttpError';
import { planKindChange, type KindChangePlanInput } from './kindChangePlan';

const sub = { id: 2, name: 'Patreon', type: 'subscription' as const };
const buy = { id: 1, name: 'DLsite', type: 'purchase' as const };
const sns = { id: 3, name: 'X', type: 'social_media' as const };

function input(over: Partial<KindChangePlanInput> = {}): KindChangePlanInput {
  return {
    content: { parentContentId: null, deletedAt: null, platformId: 1, currentKind: 'purchase' },
    to: 'subscription',
    platformIdInput: undefined,
    platform: buy,
    ...over
  };
}

function fail(arg: KindChangePlanInput): HttpError {
  try {
    planKindChange(arg);
  } catch (e) {
    return e as HttpError;
  }
  throw new Error('投げられなかった');
}

describe('planKindChange', () => {
  it('バリアントは 400', () => {
    const e = fail(
      input({
        content: { parentContentId: 5, deletedAt: null, platformId: 1, currentKind: 'purchase' }
      })
    );
    expect([e.status, e.message]).toEqual([400, 'バリアントの種類は本体に従います']);
  });

  it('ゴミ箱は 409', () => {
    const e = fail(
      input({
        content: {
          parentContentId: null,
          deletedAt: new Date(),
          platformId: 1,
          currentKind: 'purchase'
        }
      })
    );
    expect([e.status, e.message]).toEqual([409, 'ゴミ箱にある作品は種類を変えられません']);
  });

  it('同じ種類は 400', () => {
    const e = fail(input({ to: 'purchase' }));
    expect([e.status, e.message]).toEqual([400, '今と同じ種類です']);
  });

  it('購入 → サブスクで今のサイトが購入種別なら選び直し（400）', () => {
    const e = fail(input());
    expect(e.status).toBe(400);
    expect(e.message).toBe('サイト「DLsite」はサブスクのサイトではありません。選び直してください');
  });

  it('SNS の文言', () => {
    const e = fail(input({ to: 'social_media' }));
    expect(e.message).toBe('サイト「DLsite」はSNSのサイトではありません。選び直してください');
  });

  it('サイトを選び直せば通り、platformId が変わる', () => {
    const plan = planKindChange(input({ platformIdInput: 2, platform: sub }));
    expect(plan).toEqual({ platformId: 2, platformChanged: true, clearPriceRecordFields: false });
  });

  it('見つからないサイト指定は 400', () => {
    const e = fail(input({ platformIdInput: 99, platform: null }));
    expect([e.status, e.message]).toEqual([400, 'サイトが見つかりません']);
  });

  it('サイトが未設定の作品は任意（そのまま通る）', () => {
    const plan = planKindChange(
      input({
        content: {
          parentContentId: null,
          deletedAt: null,
          platformId: null,
          currentKind: 'purchase'
        },
        platform: null
      })
    );
    expect(plan.platformId).toBeNull();
    expect(plan.platformChanged).toBe(false);
  });

  it('購入へは全種別のサイトのまま通る', () => {
    const plan = planKindChange(
      input({
        to: 'purchase',
        content: {
          parentContentId: null,
          deletedAt: null,
          platformId: 2,
          currentKind: 'subscription'
        },
        platform: sub
      })
    );
    expect(plan).toEqual({ platformId: 2, platformChanged: false, clearPriceRecordFields: true });
  });

  it('購入へ null を送ると未設定にする', () => {
    const plan = planKindChange(
      input({
        to: 'purchase',
        content: {
          parentContentId: null,
          deletedAt: null,
          platformId: 2,
          currentKind: 'subscription'
        },
        platformIdInput: null,
        platform: null
      })
    );
    expect(plan).toEqual({ platformId: null, platformChanged: true, clearPriceRecordFields: true });
  });

  it('サイトのある作品を購入以外へ null で未設定にはできない（400）', () => {
    const e = fail(input({ platformIdInput: null, platform: null }));
    expect([e.status, e.message]).toEqual([400, 'サイトを選んでください']);
  });

  it('サブスクの同種サイトのまま SNS へは選び直し、SNS サイトなら通る', () => {
    const base = {
      content: {
        parentContentId: null,
        deletedAt: null,
        platformId: 2,
        currentKind: 'subscription' as const
      },
      to: 'social_media' as const
    };
    expect(fail(input({ ...base, platform: sub })).status).toBe(400);
    const plan = planKindChange(input({ ...base, platformIdInput: 3, platform: sns }));
    expect(plan.platformChanged).toBe(true);
  });

  it('サブスクへの付け替えは価格記録を外さない', () => {
    const plan = planKindChange(
      input({
        content: {
          parentContentId: null,
          deletedAt: null,
          platformId: 2,
          currentKind: 'social_media'
        },
        platform: sub
      })
    );
    expect(plan.clearPriceRecordFields).toBe(false);
  });

  it('現在の種類が無い（詳細行が無い）作品も付け替えられる', () => {
    const plan = planKindChange(
      input({
        content: { parentContentId: null, deletedAt: null, platformId: null, currentKind: null },
        to: 'purchase',
        platform: null
      })
    );
    expect(plan.clearPriceRecordFields).toBe(true);
  });
});
