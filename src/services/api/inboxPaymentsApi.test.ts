import { describe, it, expect, vi, beforeEach } from 'vitest';

// 丸ごとモックにすると同じモジュールの ApiError まで消えてエラー経路で落ちる（docs/lessons.md）
vi.mock('../apiFetch', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../apiFetch')>();
  return { ...actual, apiFetch: vi.fn() };
});

import { apiFetch, ApiError } from '../apiFetch';
import { inboxPaymentsApi } from './inboxPaymentsApi';

const mockApiFetch = vi.mocked(apiFetch);

const okJson = (body: unknown): Response =>
  ({ ok: true, status: 200, json: () => Promise.resolve(body) }) as Response;
const errJson = (status: number, body: unknown): Response =>
  ({ ok: false, status, json: () => Promise.resolve(body) }) as Response;

function lastCall() {
  const [url, init] = mockApiFetch.mock.calls[0];
  return { url: String(url), init: init as RequestInit | undefined };
}

beforeEach(() => {
  mockApiFetch.mockReset();
});

describe('inboxPaymentsApi.getPaymentProposals', () => {
  it.each([
    ['ふつう', 'サンプル支援サイト', 'pay-4821', undefined, 'platform=%E3%82%B5'],
    ['payee に / と空白', 'site', 'a/b c', undefined, 'payee=a%2Fb+c'],
    [
      'payee に日本語・記号',
      'site',
      '山田&太郎=1',
      undefined,
      'payee=%E5%B1%B1%E7%94%B0%26%E5%A4%AA%E9%83%8E%3D1'
    ]
  ] as const)(
    '%s は URLSearchParams でエンコードする',
    async (_n, platform, payee, creatorId, expected) => {
      mockApiFetch.mockResolvedValue(okJson({}));
      await inboxPaymentsApi.getPaymentProposals(platform, payee, creatorId);
      const { url } = lastCall();
      expect(url.startsWith('/api/inbox/payments/proposals?')).toBe(true);
      expect(url).toContain(expected);
      expect(url).not.toContain('creatorId');
    }
  );

  it('creatorId を渡すとクエリに載せる', async () => {
    mockApiFetch.mockResolvedValue(okJson({}));
    await inboxPaymentsApi.getPaymentProposals('site', 'p', 12);
    expect(new URL(lastCall().url, 'http://x').searchParams.get('creatorId')).toBe('12');
  });

  it('platform と payee を往復で読み戻せる', async () => {
    mockApiFetch.mockResolvedValue(okJson({}));
    await inboxPaymentsApi.getPaymentProposals('サイト A', '山田/太郎 &x', undefined);
    const params = new URL(lastCall().url, 'http://x').searchParams;
    expect(params.get('platform')).toBe('サイト A');
    expect(params.get('payee')).toBe('山田/太郎 &x');
  });

  it('失敗は ApiError', async () => {
    mockApiFetch.mockResolvedValue(errJson(400, { error: 'platform を指定してください' }));
    await expect(inboxPaymentsApi.getPaymentProposals('', 'p')).rejects.toBeInstanceOf(ApiError);
  });
});

describe('inboxPaymentsApi.importPaymentProposal', () => {
  const req = {
    platform: 'site',
    payee: { externalId: 'p-1' },
    kind: 'new' as const,
    paymentIds: [1, 2],
    target: { planId: 3 },
    creatorId: 9
  };

  it('POST /api/inbox/payments/import に JSON 本文を送り、結果を返す', async () => {
    mockApiFetch.mockResolvedValue(okJson({ contractId: 5, linked: 2 }));
    expect(await inboxPaymentsApi.importPaymentProposal(req)).toEqual({ contractId: 5, linked: 2 });
    const { url, init } = lastCall();
    expect(url).toBe('/api/inbox/payments/import');
    expect(init?.method).toBe('POST');
    expect(init?.headers).toEqual({ 'Content-Type': 'application/json' });
    expect(JSON.parse(String(init?.body))).toEqual(req);
  });

  it('409 は status と detail（conflictId）を持つ ApiError で投げる', async () => {
    mockApiFetch.mockResolvedValue(errJson(409, { error: '期間が重なります', conflictId: 7 }));
    const err = await inboxPaymentsApi.importPaymentProposal(req).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect(err).toMatchObject({
      status: 409,
      message: '期間が重なります',
      detail: { conflictId: 7 }
    });
  });
});

describe('inboxPaymentsApi.skipPayments', () => {
  it('POST /api/inbox/payments/skip に paymentIds と skipped を送る', async () => {
    mockApiFetch.mockResolvedValue(okJson({ updated: 2 }));
    const res = await inboxPaymentsApi.skipPayments({ paymentIds: [1, 2], skipped: true });
    expect(res).toEqual({ updated: 2 });
    const { url, init } = lastCall();
    expect(url).toBe('/api/inbox/payments/skip');
    expect(init?.method).toBe('POST');
    expect(JSON.parse(String(init?.body))).toEqual({ paymentIds: [1, 2], skipped: true });
  });

  it('失敗は ApiError', async () => {
    mockApiFetch.mockResolvedValue(errJson(404, { error: '決済が見つかりません' }));
    await expect(
      inboxPaymentsApi.skipPayments({ paymentIds: [1], skipped: false })
    ).rejects.toMatchObject({ status: 404 });
  });
});

describe('inboxPaymentsApi.keepPaymentContractOpen', () => {
  const req = {
    platform: 'site',
    payee: { externalId: 'p-1' },
    contractId: 8,
    endedAt: '2025-06-10'
  };

  it('POST /api/inbox/payments/keep-open に JSON 本文を送り、結果を返す', async () => {
    mockApiFetch.mockResolvedValue(okJson({ contractId: 8 }));
    expect(await inboxPaymentsApi.keepPaymentContractOpen(req)).toEqual({ contractId: 8 });
    const { url, init } = lastCall();
    expect(url).toBe('/api/inbox/payments/keep-open');
    expect(init?.method).toBe('POST');
    expect(init?.headers).toEqual({ 'Content-Type': 'application/json' });
    expect(JSON.parse(String(init?.body))).toEqual(req);
  });

  it('409（案が古い）は ApiError', async () => {
    mockApiFetch.mockResolvedValue(errJson(409, { error: '案が古くなっています' }));
    await expect(inboxPaymentsApi.keepPaymentContractOpen(req)).rejects.toMatchObject({
      status: 409
    });
  });
});

describe('inboxPaymentsApi.getPendingPaymentCount', () => {
  it('GET /api/inbox/payments?state=pending&pageSize=1 の total を返す', async () => {
    mockApiFetch.mockResolvedValue(okJson({ items: [], total: 25, page: 1, pageSize: 1 }));
    expect(await inboxPaymentsApi.getPendingPaymentCount()).toBe(25);
    const params = new URL(lastCall().url, 'http://x').searchParams;
    expect(lastCall().url.startsWith('/api/inbox/payments?')).toBe(true);
    expect(params.get('state')).toBe('pending');
    expect(params.get('pageSize')).toBe('1');
  });

  it('失敗は ApiError', async () => {
    mockApiFetch.mockResolvedValue(errJson(403, { error: '権限がありません' }));
    await expect(inboxPaymentsApi.getPendingPaymentCount()).rejects.toBeInstanceOf(ApiError);
  });
});

describe('inboxPaymentsApi.rememberPayeeCreator', () => {
  it('POST /api/inbox/payee-creators/remember へ要求をそのまま送り、結果を返す', async () => {
    mockApiFetch.mockResolvedValue(okJson({ outcome: 'created' }));
    const req = { platformId: 3, payeeExternalId: 'site-1', creatorId: 21 };

    expect(await inboxPaymentsApi.rememberPayeeCreator(req)).toEqual({ outcome: 'created' });
    const { url, init } = lastCall();
    expect(url).toBe('/api/inbox/payee-creators/remember');
    expect(init?.method).toBe('POST');
    expect(JSON.parse(String(init?.body))).toEqual(req);
  });

  it('失敗は ApiError', async () => {
    mockApiFetch.mockResolvedValue(errJson(404, { error: 'クリエイターが見つかりません' }));
    await expect(
      inboxPaymentsApi.rememberPayeeCreator({ platformId: 1, payeeExternalId: 'a', creatorId: 9 })
    ).rejects.toMatchObject({ status: 404 });
  });
});
