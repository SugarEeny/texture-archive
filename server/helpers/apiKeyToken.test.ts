// @vitest-environment node
import { describe, it, expect } from 'vitest';
import {
  API_KEY_PREFIX_LENGTH,
  generateApiKeyToken,
  hashApiKeyToken,
  looksLikeApiKeyToken
} from './apiKeyToken';

describe('hashApiKeyToken', () => {
  it('SHA-256 の既知ベクタと一致する', () => {
    // NIST の標準テストベクタ（独立した真値）。実装と同じ手順で期待値を組み立てると
    // 何を変えても一致する空回りのテストになるため、外部由来の固定値で照合する
    expect(hashApiKeyToken('abc')).toBe(
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad'
    );
  });

  it('同じトークンからは常に同じハッシュが出る', () => {
    const { token } = generateApiKeyToken();
    expect(hashApiKeyToken(token)).toBe(hashApiKeyToken(token));
  });
});

describe('generateApiKeyToken', () => {
  it('トークン・ハッシュ・表示用プレフィックスを返す', () => {
    const { token, tokenHash, prefix } = generateApiKeyToken();
    expect(tokenHash).toBe(hashApiKeyToken(token));
    expect(prefix).toBe(token.slice(0, API_KEY_PREFIX_LENGTH));
    expect(token.startsWith(prefix)).toBe(true);
  });

  it('毎回異なるトークンを返す', () => {
    // 32byte のランダムなので衝突は現実的に起きない。同じ値が返る実装（定数・
    // シード固定）になっていないことの担保
    const tokens = new Set(Array.from({ length: 50 }, () => generateApiKeyToken().token));
    expect(tokens.size).toBe(50);
  });

  it('URL に直接載せられる文字だけで構成される', () => {
    // <img src="...?api_key=..."> に素で書けることが要件なので、
    // パーセントエンコードが要る文字を含んではいけない
    for (let i = 0; i < 20; i++) {
      expect(generateApiKeyToken().token).toMatch(/^ta_[A-Za-z0-9_-]+$/);
    }
  });
});

describe('looksLikeApiKeyToken', () => {
  it('自前のトークン形式だけを受け入れる', () => {
    expect(looksLikeApiKeyToken(generateApiKeyToken().token)).toBe(true);
    // セッション Cookie の値（base64url だが ta_ が付かない）を誤って
    // API キーとして扱わないための足切り
    expect(looksLikeApiKeyToken('SGVsbG9Xb3JsZA')).toBe(false);
    expect(looksLikeApiKeyToken('')).toBe(false);
    expect(looksLikeApiKeyToken('ta_')).toBe(false);
    expect(looksLikeApiKeyToken('ta_あいう')).toBe(false);
  });
});
