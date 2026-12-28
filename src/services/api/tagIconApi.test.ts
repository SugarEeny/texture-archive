import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../apiFetch', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../apiFetch')>();
  return { ...actual, apiFetch: vi.fn() };
});

import { apiFetch } from '../apiFetch';
import { tagIconApi } from './tagIconApi';

const mockApiFetch = vi.mocked(apiFetch);
const ok = { ok: true, status: 200, json: async () => ({ success: true }) } as Response;

beforeEach(() => {
  mockApiFetch.mockReset();
  mockApiFetch.mockResolvedValue(ok);
});

describe('tagIconApi', () => {
  it('uploadTagIcon は raw body で POST /tags/:id/icon', async () => {
    const file = new File(['x'], 'a.png', { type: 'image/png' });
    await tagIconApi.uploadTagIcon(4, file);
    expect(mockApiFetch).toHaveBeenCalledWith('/api/tags/4/icon', { method: 'POST', body: file });
  });

  it('setTagIconFromContent は contentId を JSON で POST', async () => {
    await tagIconApi.setTagIconFromContent(4, 99);
    const [url, init] = mockApiFetch.mock.calls[0];
    expect(url).toBe('/api/tags/4/icon/from-content');
    expect(init?.method).toBe('POST');
    expect(JSON.parse(String(init?.body))).toEqual({ contentId: 99 });
  });

  it('removeTagIcon は DELETE /tags/:id/icon', async () => {
    await tagIconApi.removeTagIcon(4);
    expect(mockApiFetch).toHaveBeenCalledWith('/api/tags/4/icon', { method: 'DELETE' });
  });

  it('失敗時は throw する', async () => {
    mockApiFetch.mockResolvedValue({
      ok: false,
      status: 400,
      json: async () => ({ error: '画像ではありません' })
    } as Response);
    await expect(tagIconApi.removeTagIcon(4)).rejects.toThrow('画像ではありません');
  });
});
