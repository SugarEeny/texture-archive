import { describe, expect, it, vi, beforeEach } from 'vitest';

vi.mock('../api', () => ({
  api: {
    attachCollected: vi.fn(),
    createPriceRecord: vi.fn()
  }
}));

import { api } from '../api';
import { ApiError } from '../apiFetch';
import {
  ATTACH_FAILED_MESSAGE,
  PRICE_FAILED_MESSAGE,
  PURCHASE_FAILED_MESSAGE,
  CollectedSideEffectError,
  runCollectedSideEffects
} from './runCollectedSideEffects';

const mockAttach = vi.mocked(api.attachCollected);
const mockCreatePriceRecord = vi.mocked(api.createPriceRecord);

const ATTACHED = {
  contentId: 9,
  platformId: 3,
  externalId: 'RJ01',
  urlFilled: true,
  purchase: 'none' as const
};
const INPUT = {
  contentId: 9,
  collected: { platform: 'サイトA', externalId: 'RJ01' },
  recordPurchase: false,
  hasListPrice: false,
  hasPaidPrice: false
};

beforeEach(() => {
  mockAttach.mockReset();
  mockCreatePriceRecord.mockReset();
  mockAttach.mockResolvedValue(ATTACHED);
  mockCreatePriceRecord.mockResolvedValue({ id: 'p1' } as never);
});

describe('runCollectedSideEffects', () => {
  it('attach だけを呼び、記事は作らない（説明文・記事本文は保存前の下書きで、保存の前に作られる）', async () => {
    const result = await runCollectedSideEffects(INPUT);

    expect(mockAttach).toHaveBeenCalledTimes(1);
    expect(result).toEqual({ attach: ATTACHED, purchaseRecorded: false, priceCreated: false });
  });

  it('attach には鍵・作品 id・取り込みの意思をそのまま渡す', async () => {
    await runCollectedSideEffects({ ...INPUT, recordPurchase: true });
    expect(mockAttach).toHaveBeenCalledWith({
      platform: 'サイトA',
      externalId: 'RJ01',
      contentId: 9,
      recordPurchase: true
    });
  });

  it('attach が 409（別の鍵）なら段階 attach の Error を投げる', async () => {
    mockAttach.mockRejectedValue(new ApiError(409, '作品には別の鍵が入っています'));

    const err = await runCollectedSideEffects(INPUT).catch((e: unknown) => e);

    expect(err).toBeInstanceOf(CollectedSideEffectError);
    expect(err).toMatchObject({ stage: 'attach', message: ATTACH_FAILED_MESSAGE });
  });

  it('投げるのは Error のサブクラス（既存の catch 側が壊れない）', async () => {
    mockAttach.mockRejectedValue(new Error('network'));
    const err = await runCollectedSideEffects(INPUT).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(Error);
    expect((err as CollectedSideEffectError).reason).toBeInstanceOf(Error);
  });
});

describe('runCollectedSideEffects - 定価（編集ページの補完）', () => {
  const WITH_PRICE = { ...INPUT, listPrice: { price: 1200, currency: 'JPY' } };

  it('attach → 定価の順に呼ぶ', async () => {
    const calls: string[] = [];
    mockAttach.mockImplementation(async () => {
      calls.push('attach');
      return ATTACHED;
    });
    mockCreatePriceRecord.mockImplementation(async () => {
      calls.push('price');
      return { id: 'p1' } as never;
    });

    const result = await runCollectedSideEffects(WITH_PRICE);

    expect(calls).toEqual(['attach', 'price']);
    expect(result.priceCreated).toBe(true);
  });

  it('priceType=list で価格・通貨をそのまま渡す', async () => {
    await runCollectedSideEffects(WITH_PRICE);
    expect(mockCreatePriceRecord).toHaveBeenCalledWith(9, {
      priceType: 'list',
      price: 1200,
      currency: 'JPY'
    });
  });

  it('listPrice が無ければ定価を作らない', async () => {
    const result = await runCollectedSideEffects(INPUT);
    expect(mockCreatePriceRecord).not.toHaveBeenCalled();
    expect(result.priceCreated).toBe(false);
  });

  // priceType='list' に unique は無い。再取り込みのたびに増やさない
  it('既に定価があれば作らない', async () => {
    const result = await runCollectedSideEffects({ ...WITH_PRICE, hasListPrice: true });
    expect(mockCreatePriceRecord).not.toHaveBeenCalled();
    expect(result.priceCreated).toBe(false);
  });

  it('定価の登録に失敗したら段階 price の Error を投げる（紐付けは済んでいる）', async () => {
    mockCreatePriceRecord.mockRejectedValue(new ApiError(500, '登録に失敗しました'));

    const err = await runCollectedSideEffects(WITH_PRICE).catch((e: unknown) => e);

    expect(err).toMatchObject({ stage: 'price', message: PRICE_FAILED_MESSAGE });
    expect(mockAttach).toHaveBeenCalledTimes(1);
  });
});

// 編集ページには価格欄が無いので、取り込んだ購入から paid を作るのはここ。
// **attach より先に作る**のは、attach が「作品の paid がちょうど1件」を見て印を張るため
describe('購入価格（編集ページの補完）', () => {
  const WITH_PURCHASE = {
    ...INPUT,
    recordPurchase: true,
    purchasePrice: { price: 1188, currency: 'JPY', purchasedAt: '2026-01-25T06:06:00.000Z' }
  };

  it('購入価格 → attach の順に呼び、priceType=paid と購入日を渡す', async () => {
    const calls: string[] = [];
    mockCreatePriceRecord.mockImplementation(async () => {
      calls.push('paid');
      return { id: 'p1' } as never;
    });
    mockAttach.mockImplementation(async () => {
      calls.push('attach');
      return ATTACHED;
    });

    const result = await runCollectedSideEffects(WITH_PURCHASE);

    expect(calls).toEqual(['paid', 'attach']);
    expect(mockCreatePriceRecord).toHaveBeenCalledWith(9, {
      priceType: 'paid',
      price: 1188,
      currency: 'JPY',
      acquiredAt: '2026-01-25T06:06:00.000Z'
    });
    expect(result.purchaseRecorded).toBe(true);
  });

  // 追加ページはフォームの価格欄が既に作っている。ここで作ると支出が二重になる
  it('指定が無ければ作らない', async () => {
    const result = await runCollectedSideEffects(INPUT);
    expect(mockCreatePriceRecord).not.toHaveBeenCalled();
    expect(result.purchaseRecorded).toBe(false);
  });

  it('作成に失敗したら attach へ進まない（印の張り先が無いまま鍵だけ入るのを避ける）', async () => {
    mockCreatePriceRecord.mockRejectedValue(new ApiError(500, 'boom'));

    const err = await runCollectedSideEffects(WITH_PURCHASE).catch((e: unknown) => e);

    expect(err).toBeInstanceOf(CollectedSideEffectError);
    expect((err as CollectedSideEffectError).stage).toBe('purchase');
    expect((err as CollectedSideEffectError).message).toBe(PURCHASE_FAILED_MESSAGE);
    expect(mockAttach).not.toHaveBeenCalled();
  });
});
