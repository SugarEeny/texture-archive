import { describe, it, expect, vi, afterEach } from 'vitest';
import { safeRandomUUID } from './uuid';

const UUID_V4_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

describe('safeRandomUUID', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('UUID v4 形式の文字列を返す', () => {
    const id = safeRandomUUID();
    expect(id).toMatch(UUID_V4_RE);
  });

  it('crypto.randomUUID が使えないとき getRandomValues 経由で UUID v4 を返す', () => {
    // 非セキュアコンテキスト（LAN IP）を模擬: randomUUID を undefined に
    vi.spyOn(crypto, 'randomUUID').mockImplementation(undefined as never);
    const id = safeRandomUUID();
    expect(id).toMatch(UUID_V4_RE);
  });

  it('連続呼び出しで重複しない', () => {
    const ids = Array.from({ length: 50 }, () => safeRandomUUID());
    expect(new Set(ids).size).toBe(50);
  });
});
