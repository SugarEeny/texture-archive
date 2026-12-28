import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../apiFetch', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../apiFetch')>();
  return { ...actual, apiFetch: vi.fn() };
});

import { apiFetch } from '../apiFetch';
import { carryoverApi } from './carryoverApi';

const mockApiFetch = vi.mocked(apiFetch);

function okJson(body: unknown): Response {
  return { ok: true, status: 200, json: async () => body } as Response;
}

/** 呼び出された URL のクエリを取り出す */
function calledQuery(): URLSearchParams {
  const [url] = mockApiFetch.mock.calls[0];
  return new URL(String(url), 'http://localhost').searchParams;
}

beforeEach(() => {
  mockApiFetch.mockReset();
});

describe('getCarryoverCandidates', () => {
  it('タイトルは往復して元の文字列に戻る（空白・日本語が壊れない）', async () => {
    mockApiFetch.mockResolvedValue(okJson({ candidates: [] }));

    await carryoverApi.getCarryoverCandidates('ダンジョン飯 5巻');

    const [url] = mockApiFetch.mock.calls[0];
    expect(String(url)).toContain('/api/carryover-candidates?');
    expect(calledQuery().get('title')).toBe('ダンジョン飯 5巻');
  });

  it('limit を渡したときだけクエリに載る', async () => {
    mockApiFetch.mockResolvedValue(okJson({ candidates: [] }));

    await carryoverApi.getCarryoverCandidates('あい', { limit: 5 });
    expect(calledQuery().get('limit')).toBe('5');

    mockApiFetch.mockClear();
    await carryoverApi.getCarryoverCandidates('あい');
    expect(calledQuery().has('limit')).toBe(false);
  });

  it('AbortSignal を素通しする（入力のたびに前の要求を捨てられる）', async () => {
    mockApiFetch.mockResolvedValue(okJson({ candidates: [] }));
    const controller = new AbortController();

    await carryoverApi.getCarryoverCandidates('あい', { signal: controller.signal });

    expect(mockApiFetch.mock.calls[0][1]?.signal).toBe(controller.signal);
  });

  it('失敗したら日本語メッセージの Error を投げる', async () => {
    mockApiFetch.mockResolvedValue({ ok: false, status: 500 } as Response);

    await expect(carryoverApi.getCarryoverCandidates('あい')).rejects.toThrow(
      '引き継ぎ候補の取得に失敗しました'
    );
  });
});
