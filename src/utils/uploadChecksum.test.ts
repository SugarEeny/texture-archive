// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import {
  UPLOAD_CHUNK_SIZE,
  computeChunkChecksum,
  applyChunkChecksumHeader,
  shouldRetryChecksum
} from './uploadChecksum';

// 既知ベクタ（SHA-256 → base64）。node の crypto で検算済み。
const SHA256_ABC_B64 = 'ungWv48Bz+pBQUDeXa4iI7ADYaOWF3qctBD/YfIAFa0=';
const SHA256_EMPTY_B64 = '47DEQpj8HBSa+/TImW+5JCeuQeRkm5NMpJWZG3hSuFU=';
const OCTET_STREAM = 'application/offset+octet-stream';

/** onBeforeRequest 用の HttpRequest モック。ヘッダの読み書きを記録する。 */
function makeReqMock(headers: Record<string, string>) {
  const store: Record<string, string> = { ...headers };
  return {
    getMethod: () => 'PATCH',
    getHeader: (h: string) => store[h],
    setHeader: vi.fn((h: string, v: string) => {
      store[h] = v;
    }),
    store
  };
}

describe('UPLOAD_CHUNK_SIZE', () => {
  it('32MB 定数', () => {
    expect(UPLOAD_CHUNK_SIZE).toBe(32 * 1024 * 1024);
  });
});

describe('computeChunkChecksum', () => {
  it('"abc" の SHA-256 base64 が既知ベクタと一致', async () => {
    expect(await computeChunkChecksum(new Blob(['abc']))).toBe(SHA256_ABC_B64);
  });

  it('空 Blob の SHA-256 base64 が既知ベクタと一致', async () => {
    expect(await computeChunkChecksum(new Blob([]))).toBe(SHA256_EMPTY_B64);
  });
});

// LAN の HTTP（http://192.168.x.x）は安全なオリジンでないため、ブラウザは crypto.subtle を出さない。
// それで PATCH の前に TypeError（reading 'digest'）で落ち、アップロードが一切できなかった（TrueNAS で起きた）
describe('computeChunkChecksum（crypto.subtle が無い環境）', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  function stubInsecureCrypto() {
    vi.stubGlobal('crypto', { getRandomValues: crypto.getRandomValues.bind(crypto) });
    expect(globalThis.crypto.subtle).toBeUndefined();
  }

  it('"abc" でも同じ既知ベクタになる', async () => {
    stubInsecureCrypto();
    expect(await computeChunkChecksum(new Blob(['abc']))).toBe(SHA256_ABC_B64);
  });

  it('空 Blob でも同じ既知ベクタになる', async () => {
    stubInsecureCrypto();
    expect(await computeChunkChecksum(new Blob([]))).toBe(SHA256_EMPTY_B64);
  });

  it('ヘッダの付与まで通る', async () => {
    stubInsecureCrypto();
    const req = makeReqMock({ 'Content-Type': OCTET_STREAM, 'Upload-Offset': '0' });
    await applyChunkChecksumHeader(req, { data: new Blob(['abc']) });
    expect(req.setHeader).toHaveBeenCalledWith('Upload-Checksum', `sha256 ${SHA256_ABC_B64}`);
  });
});

describe('applyChunkChecksumHeader', () => {
  it('チャンク本体を持つ PATCH に Upload-Checksum ヘッダを付与', async () => {
    const req = makeReqMock({ 'Content-Type': OCTET_STREAM, 'Upload-Offset': '0' });
    await applyChunkChecksumHeader(req, { data: new Blob(['abc']) });
    expect(req.setHeader).toHaveBeenCalledWith('Upload-Checksum', `sha256 ${SHA256_ABC_B64}`);
  });

  it('Upload-Offset の位置からチャンクを切り出してハッシュする', async () => {
    // 先頭3バイトを飛ばした位置から 'abc' を切り出す想定
    const req = makeReqMock({ 'Content-Type': OCTET_STREAM, 'Upload-Offset': '3' });
    await applyChunkChecksumHeader(req, { data: new Blob(['XXXabc']) });
    expect(req.setHeader).toHaveBeenCalledWith('Upload-Checksum', `sha256 ${SHA256_ABC_B64}`);
  });

  it('チャンク本体を持たないリクエスト（Content-Type 無し）は付与しない', async () => {
    const req = makeReqMock({ 'Upload-Offset': '0' });
    await applyChunkChecksumHeader(req, { data: new Blob(['abc']) });
    expect(req.setHeader).not.toHaveBeenCalled();
  });

  it('data が Blob でない（リモート等）場合は付与しない', async () => {
    const req = makeReqMock({ 'Content-Type': OCTET_STREAM, 'Upload-Offset': '0' });
    await applyChunkChecksumHeader(req, { data: { size: 3 } });
    expect(req.setHeader).not.toHaveBeenCalled();
  });
});

describe('shouldRetryChecksum', () => {
  const next = vi.fn(() => false);

  it('HTTP 460（チャンク破損）は再送可能扱い（true）で next を呼ばない', () => {
    const err = { originalResponse: { getStatus: () => 460 } };
    expect(shouldRetryChecksum(err, 0, {}, next)).toBe(true);
    expect(next).not.toHaveBeenCalled();
  });

  it('460 以外は既定の判定（next）へ委譲する', () => {
    const err = { originalResponse: { getStatus: () => 500 } };
    expect(shouldRetryChecksum(err, 0, {}, next)).toBe(false);
    expect(next).toHaveBeenCalledWith(err);
  });

  it('レスポンス無し（ネットワークエラー等）も next へ委譲する', () => {
    const err = { originalResponse: null };
    shouldRetryChecksum(err, 0, {}, next);
    expect(next).toHaveBeenCalledWith(err);
  });
});
