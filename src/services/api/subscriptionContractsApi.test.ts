import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../apiFetch', () => ({ apiFetch: vi.fn() }));

import { apiFetch } from '../apiFetch';
import { subscriptionContractsApi } from './subscriptionContractsApi';

const mockApiFetch = vi.mocked(apiFetch);

function okJson(body: unknown): Response {
  return { ok: true, json: async () => body } as Response;
}

function errJson(body: unknown): Response {
  return { ok: false, json: async () => body } as Response;
}

const CONTRACT = {
  id: 1,
  targetKind: 'plan',
  targetId: 3,
  targetName: '作者A / プレミアム',
  planId: 3,
  platformId: null,
  planArchived: false,
  amount: 500,
  currency: 'JPY',
  baseAmount: 500,
  baseCurrency: 'JPY',
  cycle: 'monthly',
  startedAt: '2026-03-01',
  endedAt: null,
  note: null,
  source: 'manual',
  externalRef: null
};

/** PUT は全項目の置き換えなので、更新でも作成と同じ形を送る */
const FULL_INPUT = {
  planId: 3,
  platformId: null,
  amount: 500,
  cycle: 'monthly' as const,
  startedAt: '2026-03-01',
  endedAt: '2026-06-30',
  note: null
};

beforeEach(() => {
  mockApiFetch.mockReset();
});

describe('getSubscriptionContracts', () => {
  it('契約一覧を取得する', async () => {
    mockApiFetch.mockResolvedValue(okJson([CONTRACT]));

    const result = await subscriptionContractsApi.getSubscriptionContracts();

    expect(mockApiFetch).toHaveBeenCalledWith('/api/subscription-contracts');
    expect(result).toEqual([CONTRACT]);
  });

  it('失敗したら日本語メッセージで throw する', async () => {
    mockApiFetch.mockResolvedValue(errJson({}));

    await expect(subscriptionContractsApi.getSubscriptionContracts()).rejects.toThrow(
      'サブスク契約の取得に失敗しました'
    );
  });
});

describe('createSubscriptionContract', () => {
  it('入力を JSON body に載せて POST する', async () => {
    mockApiFetch.mockResolvedValue(okJson(CONTRACT));

    const result = await subscriptionContractsApi.createSubscriptionContract({
      planId: 3,
      amount: 500,
      cycle: 'monthly',
      startedAt: '2026-03-01'
    });

    expect(mockApiFetch).toHaveBeenCalledWith('/api/subscription-contracts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        planId: 3,
        amount: 500,
        cycle: 'monthly',
        startedAt: '2026-03-01'
      })
    });
    expect(result).toEqual(CONTRACT);
  });

  // 期間重複(409)・排他違反(400) の理由は本文にしか無いので、握り潰すと原因が伝わらない
  it('サーバーの拒否理由をそのまま伝える', async () => {
    mockApiFetch.mockResolvedValue(errJson({ error: '同じ対象の契約期間が重複しています' }));

    await expect(
      subscriptionContractsApi.createSubscriptionContract({
        planId: 3,
        amount: 500,
        cycle: 'monthly',
        startedAt: '2026-03-01'
      })
    ).rejects.toThrow('同じ対象の契約期間が重複しています');
  });

  it('本文が JSON でなくても既定メッセージで throw する', async () => {
    mockApiFetch.mockResolvedValue({
      ok: false,
      json: async () => {
        throw new SyntaxError('Unexpected token');
      }
    } as unknown as Response);

    await expect(
      subscriptionContractsApi.createSubscriptionContract({
        planId: 3,
        amount: 500,
        cycle: 'monthly',
        startedAt: '2026-03-01'
      })
    ).rejects.toThrow('サブスク契約の作成に失敗しました');
  });
});

describe('updateSubscriptionContract / deleteSubscriptionContract', () => {
  it('id 付き URL へ全項目を PUT する', async () => {
    mockApiFetch.mockResolvedValue(okJson({ ...CONTRACT, endedAt: '2026-06-30' }));

    const result = await subscriptionContractsApi.updateSubscriptionContract(1, FULL_INPUT);

    expect(mockApiFetch).toHaveBeenCalledWith('/api/subscription-contracts/1', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(FULL_INPUT)
    });
    expect(result.endedAt).toBe('2026-06-30');
  });

  it('id 付き URL へ DELETE する', async () => {
    mockApiFetch.mockResolvedValue(okJson({}));

    await subscriptionContractsApi.deleteSubscriptionContract(1);

    expect(mockApiFetch).toHaveBeenCalledWith('/api/subscription-contracts/1', {
      method: 'DELETE'
    });
  });

  it('削除に失敗したら日本語メッセージで throw する', async () => {
    mockApiFetch.mockResolvedValue(errJson({}));

    await expect(subscriptionContractsApi.deleteSubscriptionContract(1)).rejects.toThrow(
      'サブスク契約の削除に失敗しました'
    );
  });
});
