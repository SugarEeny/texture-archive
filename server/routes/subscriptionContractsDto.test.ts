// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { HttpError } from '../helpers/HttpError';
import {
  parseContractBody,
  buildContractData,
  dayToUtcDate,
  utcDateToDay,
  findOverlap,
  overlaps,
  toContractDto,
  type ContractPeriod
} from './subscriptionContractsDto';

/** Prisma の Decimal は `toNumber()` を持つオブジェクトで返る（aggregateMoney.test.ts と同じ形） */
const decimal = (n: number) => ({ toNumber: () => n });

const validBody = {
  planId: 1,
  amount: 500,
  cycle: 'monthly',
  startedAt: '2026-01-15'
};

/** 期間だけを差し替えた plan 契約の断片 */
const planPeriod = (
  startedAt: string,
  endedAt: string | null,
  extra: Partial<ContractPeriod> = {}
): ContractPeriod => ({
  planId: 1,
  platformId: null,
  cycle: 'monthly',
  startedAt,
  endedAt,
  ...extra
});

describe('parseContractBody（契約対象の排他）', () => {
  it('planId だけなら通る', () => {
    const parsed = parseContractBody(validBody);
    expect(parsed.planId).toBe(1);
    expect(parsed.platformId).toBeNull();
  });

  it('platformId だけなら通る', () => {
    const parsed = parseContractBody({ ...validBody, planId: null, platformId: 3 });
    expect(parsed.platformId).toBe(3);
    expect(parsed.planId).toBeNull();
  });

  // 両方入ると「どちらの支払いか」が決まらず、統計側で二重計上か取りこぼしになる
  it('planId と platformId の両方を指定すると 400', () => {
    expect(() => parseContractBody({ ...validBody, platformId: 3 })).toThrow(HttpError);
    try {
      parseContractBody({ ...validBody, platformId: 3 });
    } catch (e) {
      expect((e as HttpError).status).toBe(400);
    }
  });

  it('planId も platformId も無いと 400', () => {
    expect(() =>
      parseContractBody({ amount: 500, cycle: 'monthly', startedAt: '2026-01-15' })
    ).toThrow(HttpError);
  });

  it('planId が null で platformId も null なら 400', () => {
    expect(() => parseContractBody({ ...validBody, planId: null, platformId: null })).toThrow(
      HttpError
    );
  });
});

describe('parseContractBody（値域）', () => {
  it('cycle は monthly / yearly / once のみ', () => {
    for (const cycle of ['monthly', 'yearly', 'once']) {
      expect(parseContractBody({ ...validBody, cycle }).cycle).toBe(cycle);
    }
    expect(() => parseContractBody({ ...validBody, cycle: 'weekly' })).toThrow(HttpError);
  });

  it('amount が負なら 400・0 は通る', () => {
    expect(() => parseContractBody({ ...validBody, amount: -1 })).toThrow(HttpError);
    expect(parseContractBody({ ...validBody, amount: 0 }).amount).toBe(0);
  });

  it('currency は ISO 4217 の大文字3文字のみ（既定は JPY）', () => {
    expect(parseContractBody(validBody).currency).toBe('JPY');
    expect(parseContractBody({ ...validBody, currency: 'USD' }).currency).toBe('USD');
    expect(() => parseContractBody({ ...validBody, currency: 'jpy' })).toThrow(HttpError);
    expect(() => parseContractBody({ ...validBody, currency: 'JPYY' })).toThrow(HttpError);
  });

  it('source の既定は manual', () => {
    expect(parseContractBody(validBody).source).toBe('manual');
    expect(parseContractBody({ ...validBody, source: 'email' }).source).toBe('email');
    expect(() => parseContractBody({ ...validBody, source: 'csv' })).toThrow(HttpError);
  });

  it('未知のキーは 400（strict）', () => {
    expect(() => parseContractBody({ ...validBody, foo: 1 })).toThrow(HttpError);
  });
});

describe('parseContractBody（カレンダー日）', () => {
  it('YYYY-MM-DD を受理する', () => {
    expect(parseContractBody(validBody).startedAt).toBe('2026-01-15');
  });

  // 時刻を持たせると統計の日境界（既定 JST 04:00）で課金日が前日へ落ちる
  it('フル ISO instant は 400', () => {
    expect(() =>
      parseContractBody({ ...validBody, startedAt: '2026-01-15T00:00:00.000Z' })
    ).toThrow(HttpError);
  });

  it('ゼロ埋めされていない日付は 400', () => {
    expect(() => parseContractBody({ ...validBody, startedAt: '2026-1-5' })).toThrow(HttpError);
  });

  // 形だけ合っていても存在しない日は Date が Invalid になり、素通しすると保存時に 500 になる
  it('暦上存在しない日は 400', () => {
    expect(() => parseContractBody({ ...validBody, startedAt: '2026-02-30' })).toThrow(HttpError);
    expect(() => parseContractBody({ ...validBody, startedAt: '2026-13-01' })).toThrow(HttpError);
  });

  it('endedAt は startedAt 以降でなければ 400（同じ日は 1 日の契約として有効）', () => {
    expect(parseContractBody({ ...validBody, endedAt: '2026-01-16' }).endedAt).toBe('2026-01-16');
    expect(parseContractBody({ ...validBody, endedAt: '2026-01-15' }).endedAt).toBe('2026-01-15');
    expect(() => parseContractBody({ ...validBody, endedAt: '2026-01-14' })).toThrow(HttpError);
  });

  it('endedAt 省略・null は継続中として通る', () => {
    expect(parseContractBody(validBody).endedAt).toBeNull();
    expect(parseContractBody({ ...validBody, endedAt: null }).endedAt).toBeNull();
  });

  // once は「点」なので期間を持てない。アクセス期間は PriceRecord.expiresAt の仕事
  it('cycle=once に endedAt を付けると 400', () => {
    expect(() => parseContractBody({ ...validBody, cycle: 'once', endedAt: '2026-02-01' })).toThrow(
      HttpError
    );
    expect(parseContractBody({ ...validBody, cycle: 'once' }).endedAt).toBeNull();
  });
});

describe('buildContractData（保存する形）', () => {
  it('カレンダー日を UTC 00:00 の DateTime にする', () => {
    const data = buildContractData(parseContractBody({ ...validBody, endedAt: '2026-03-01' }));
    expect(data.startedAt.toISOString()).toBe('2026-01-15T00:00:00.000Z');
    expect(data.endedAt?.toISOString()).toBe('2026-03-01T00:00:00.000Z');
  });

  // 換算規則は buildPriceRecordData と同じ本体（priceRecordUtils）を通す
  it('JPY は baseAmount 未指定なら amount をコピーする', () => {
    const data = buildContractData(parseContractBody({ ...validBody, amount: 980 }));
    expect(data.baseAmount).toBe(980);
    expect(data.baseCurrency).toBe('JPY');
  });

  it('非 JPY で手動換算が無ければ baseAmount は null', () => {
    const data = buildContractData(parseContractBody({ ...validBody, amount: 5, currency: 'USD' }));
    expect(data.baseAmount).toBeNull();
  });

  it('手動入力の baseAmount を優先する', () => {
    const data = buildContractData(
      parseContractBody({ ...validBody, amount: 5, currency: 'USD', baseAmount: 750 })
    );
    expect(data.baseAmount).toBe(750);
  });
});

describe('dayToUtcDate / utcDateToDay', () => {
  it('往復しても値が変わらない', () => {
    expect(utcDateToDay(dayToUtcDate('2024-02-29'))).toBe('2024-02-29');
    expect(dayToUtcDate('2026-01-15').toISOString()).toBe('2026-01-15T00:00:00.000Z');
  });
});

describe('findOverlap / overlaps（閉区間 [startedAt, endedAt]）', () => {
  it('翌日から始まる（前の endedAt の翌日 == 次の startedAt）は重複しない', () => {
    const existing = [planPeriod('2026-01-01', '2026-03-31', { id: 1 })];
    expect(overlaps(existing, planPeriod('2026-04-01', null))).toBe(false);
  });

  it('同じ日に終わって始まる（前の endedAt == 次の startedAt）は重複', () => {
    const existing = [planPeriod('2026-01-01', '2026-04-01', { id: 1 })];
    expect(overlaps(existing, planPeriod('2026-04-01', null))).toBe(true);
  });

  it('1日重なると重複', () => {
    const existing = [planPeriod('2026-01-01', '2026-04-01', { id: 1 })];
    expect(overlaps(existing, planPeriod('2026-04-01', null))).toBe(true);
  });

  it('継続中同士は重複', () => {
    const existing = [planPeriod('2026-01-01', null, { id: 1 })];
    expect(overlaps(existing, planPeriod('2030-01-01', null))).toBe(true);
  });

  it('内包されていても重複', () => {
    const existing = [planPeriod('2026-01-01', '2026-12-01', { id: 1 })];
    expect(overlaps(existing, planPeriod('2026-03-01', '2026-04-01'))).toBe(true);
  });

  // 「間を開けて同じプランを再契約」は正当な入力
  it('期間が離れていれば同じ planId でも重複しない', () => {
    const existing = [planPeriod('2024-01-01', '2024-06-01', { id: 1 })];
    expect(overlaps(existing, planPeriod('2026-01-01', null))).toBe(false);
  });

  it('別の対象は無関係', () => {
    const existing = [planPeriod('2026-01-01', null, { id: 1 })];
    expect(overlaps(existing, planPeriod('2026-02-01', null, { planId: 2 }))).toBe(false);
    expect(
      overlaps(existing, planPeriod('2026-02-01', null, { planId: null, platformId: 1 }))
    ).toBe(false);
  });

  it('同じ platformId なら重複を見る', () => {
    const existing = [planPeriod('2026-01-01', null, { id: 1, planId: null, platformId: 7 })];
    const candidate = planPeriod('2026-02-01', null, { planId: null, platformId: 7 });
    expect(overlaps(existing, candidate)).toBe(true);
  });

  // once は点の支払いなので、期間の排他とは別の話
  it('cycle=once は候補側・既存側のどちらでも重複判定の対象外', () => {
    const existing = [planPeriod('2026-01-01', null, { id: 1 })];
    expect(overlaps(existing, planPeriod('2026-02-01', null, { cycle: 'once' }))).toBe(false);

    const existingOnce = [planPeriod('2026-02-01', null, { id: 1, cycle: 'once' })];
    expect(overlaps(existingOnce, planPeriod('2026-01-01', null))).toBe(false);
  });

  it('更新時は自分自身を重複と見なさない', () => {
    const existing = [planPeriod('2026-01-01', null, { id: 5 })];
    expect(overlaps(existing, planPeriod('2026-01-01', null, { id: 5 }))).toBe(false);
    expect(overlaps(existing, planPeriod('2026-01-01', null, { id: 6 }))).toBe(true);
  });

  it('findOverlap は衝突した契約を返す（409 の本文に使う）', () => {
    const existing = [
      planPeriod('2020-01-01', '2020-02-01', { id: 3 }),
      planPeriod('2026-01-01', null, { id: 9 })
    ];
    expect(findOverlap(existing, planPeriod('2026-05-01', null))?.id).toBe(9);
    expect(findOverlap(existing, planPeriod('2021-01-01', '2021-02-01'))).toBeNull();
  });
});

describe('toContractDto', () => {
  const row = {
    id: 1,
    planId: 2,
    platformId: null,
    amount: decimal(980),
    currency: 'JPY',
    baseAmount: decimal(980),
    baseCurrency: 'JPY',
    cycle: 'monthly',
    startedAt: new Date('2026-01-15T00:00:00.000Z'),
    endedAt: null,
    note: null,
    source: 'manual',
    externalRef: null,
    plan: {
      id: 2,
      name: 'プレミアム',
      archivedAt: null,
      author: { name: '作者A', distinguishingText: null }
    },
    platform: null,
    _count: { collectedPayments: 4 }
  };

  // フロントは値を素通しで <input type="date"> に入れる。ISO instant を返すと
  // ローカル時刻換算が挟まり UTC 以西で1日ずれる
  it('日付を YYYY-MM-DD 文字列で返す', () => {
    const dto = toContractDto(row);
    expect(dto.startedAt).toBe('2026-01-15');
    expect(dto.endedAt).toBeNull();
  });

  it('終了日も YYYY-MM-DD で返す', () => {
    const dto = toContractDto({ ...row, endedAt: new Date('2026-04-01T00:00:00.000Z') });
    expect(dto.endedAt).toBe('2026-04-01');
  });

  it('結ばれた決済の件数を paymentCount で返す', () => {
    expect(toContractDto(row).paymentCount).toBe(4);
  });

  it('Decimal を number へ落とす', () => {
    const dto = toContractDto(row);
    expect(dto.amount).toBe(980);
    expect(dto.baseAmount).toBe(980);
  });

  it('プラン契約は作者名込みの表示名を返す', () => {
    const dto = toContractDto(row);
    expect(dto.targetKind).toBe('plan');
    expect(dto.targetId).toBe(2);
    expect(dto.targetName).toBe('作者A / プレミアム');
  });

  // 同名別人の作者のプランを見分けられるよう、区別用テキストを「山田太郎（声優）」の形で添える
  // （フロントの src/utils/creatorDisplayLabel.ts と同じ書式）
  it('作者に区別用テキストがあれば作者名に添える', () => {
    const dto = toContractDto({
      ...row,
      plan: {
        id: 2,
        name: 'ファンクラブ',
        archivedAt: null,
        author: { name: '山田太郎', distinguishingText: '声優' }
      }
    });
    expect(dto.targetName).toBe('山田太郎（声優） / ファンクラブ');
  });

  it('プラットフォーム契約はプラットフォーム名を返す', () => {
    const dto = toContractDto({
      ...row,
      planId: null,
      plan: null,
      platformId: 7,
      platform: { id: 7, name: 'サンプルサブスクA', type: 'subscription' }
    });
    expect(dto.targetKind).toBe('platform');
    expect(dto.targetId).toBe(7);
    expect(dto.targetName).toBe('サンプルサブスクA');
  });
});
