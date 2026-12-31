import { describe, it, expect, vi, beforeEach } from 'vitest';

// 丸ごとモックにすると同じモジュールの ApiError まで消えてエラー経路で落ちる（docs/lessons.md）
vi.mock('../apiFetch', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../apiFetch')>();
  return { ...actual, apiFetch: vi.fn() };
});

import { apiFetch, ApiError } from '../apiFetch';
import { masterCsvApi } from './masterCsvApi';

const mockApiFetch = vi.mocked(apiFetch);

function okJson(body: unknown): Response {
  return { ok: true, status: 200, json: async () => body } as Response;
}
function errJson(status: number, body: unknown): Response {
  return { ok: false, status, json: async () => body } as Response;
}
function lastCall() {
  const [url, init] = mockApiFetch.mock.calls[0] as [string, RequestInit | undefined];
  return { url: String(url), init };
}

const file = new File(['id,title'], 'tags.csv', { type: 'text/csv' });
const plan = { summary: { created: 0, updated: 1, unchanged: 0, untouched: 3 }, errors: [] };

beforeEach(() => {
  mockApiFetch.mockReset();
});

describe('downloadMasterCsv', () => {
  it('用途をクエリに載せる', async () => {
    mockApiFetch.mockResolvedValue({
      ok: true,
      status: 200,
      blob: async () => new Blob(['x']),
      headers: { get: () => 'attachment; filename="ta-tags-20260901-120000.csv"' }
    } as unknown as Response);
    const result = await masterCsvApi.downloadMasterCsv('tags', 'plain');
    expect(lastCall().url).toContain('/master-csv/tags?profile=plain');
    // 命名規則をサーバーに一本化するため、ファイル名はヘッダーから受け取る
    expect(result.filename).toBe('ta-tags-20260901-120000.csv');
  });

  it('ID を渡すと、その行だけの書き出しを本文つきで頼む', async () => {
    mockApiFetch.mockResolvedValue({
      ok: true,
      status: 200,
      blob: async () => new Blob(['x']),
      headers: { get: () => 'attachment; filename="ta-tags-20261231-120000.csv"' }
    } as unknown as Response);
    const result = await masterCsvApi.downloadMasterCsv('tags', 'plain', [3, 5]);
    const { url, init } = lastCall();
    expect(url).toMatch(/\/master-csv\/tags\/export$/);
    expect(init?.method).toBe('POST');
    expect(JSON.parse(String(init?.body))).toEqual({ ids: [3, 5], profile: 'plain' });
    expect(result.filename).toBe('ta-tags-20261231-120000.csv');
  });

  it('ヘッダーが無ければ種目名で代替する', async () => {
    mockApiFetch.mockResolvedValue({
      ok: true,
      status: 200,
      blob: async () => new Blob(['x']),
      headers: { get: () => null }
    } as unknown as Response);
    expect((await masterCsvApi.downloadMasterCsv('tags', 'excel')).filename).toBe('ta-tags.csv');
  });

  it('失敗したら ApiError にする', async () => {
    mockApiFetch.mockResolvedValue(errJson(400, { error: 'profile は excel か plain です' }));
    await expect(masterCsvApi.downloadMasterCsv('tags', 'excel')).rejects.toThrow(ApiError);
  });
});

describe('previewMasterCsvImport', () => {
  it('File をそのまま本文に載せて text/csv で送る', async () => {
    // file.text() で先に文字列化すると、サーバの文字コード判定が効かなくなる
    mockApiFetch.mockResolvedValue(okJson(plan));
    await masterCsvApi.previewMasterCsvImport('tags', file);
    const { url, init } = lastCall();
    expect(url).toContain('/master-csv/tags/preview');
    expect(init?.method).toBe('POST');
    expect(init?.body).toBe(file);
    expect((init?.headers as Record<string, string>)['Content-Type']).toBe('text/csv');
  });

  it('下見では baseline ヘッダーを送らない', async () => {
    mockApiFetch.mockResolvedValue(okJson(plan));
    await masterCsvApi.previewMasterCsvImport('tags', file);
    expect(
      (lastCall().init?.headers as Record<string, string>)['X-Master-Csv-Baseline']
    ).toBeUndefined();
  });

  it('400 の本体を detail ごと載せる（行ごとのエラーを UI が描き直せるように）', async () => {
    const body = {
      error: 'だめ',
      errors: [{ line: 2, column: 'id', message: 'id が数値ではありません' }]
    };
    mockApiFetch.mockResolvedValue(errJson(400, body));
    await expect(masterCsvApi.previewMasterCsvImport('tags', file)).rejects.toMatchObject({
      status: 400,
      message: 'だめ',
      detail: body
    });
  });
});

describe('applyMasterCsvImport', () => {
  it('baseline をヘッダーで送る', async () => {
    mockApiFetch.mockResolvedValue(okJson(plan));
    await masterCsvApi.applyMasterCsvImport('tags', file, 'abc123', { backup: true });
    const { url, init } = lastCall();
    expect((init?.headers as Record<string, string>)['X-Master-Csv-Baseline']).toBe('abc123');
    expect(url).toContain('backup=1');
  });

  it('バックアップを外すと backup=0 を付ける', async () => {
    mockApiFetch.mockResolvedValue(okJson(plan));
    await masterCsvApi.applyMasterCsvImport('tags', file, 'abc123', { backup: false });
    expect(lastCall().url).toContain('backup=0');
  });

  it('409 を status ごと投げる（もう一度下見させるため）', async () => {
    mockApiFetch.mockResolvedValue(errJson(409, { error: '他の変更が入りました' }));
    await expect(
      masterCsvApi.applyMasterCsvImport('tags', file, 'abc123', { backup: true })
    ).rejects.toMatchObject({ status: 409 });
  });
});
