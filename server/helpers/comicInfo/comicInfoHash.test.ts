// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { hashComicInfoXml } from './comicInfoHash';

describe('hashComicInfoXml', () => {
  it('同じ入力なら同じハッシュを返す', () => {
    const xml = '<ComicInfo><Title>テスト</Title></ComicInfo>';
    expect(hashComicInfoXml(xml)).toBe(hashComicInfoXml(xml));
  });

  it('1 文字違うだけで別のハッシュになる', () => {
    const a = hashComicInfoXml('<ComicInfo><Title>テスト</Title></ComicInfo>');
    const b = hashComicInfoXml('<ComicInfo><Title>テスト!</Title></ComicInfo>');
    expect(a).not.toBe(b);
  });

  it('空文字列は sha256 の既知ベクタを返す', () => {
    expect(hashComicInfoXml('')).toBe(
      'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855'
    );
  });

  it('16 進 64 文字を返す', () => {
    expect(hashComicInfoXml('abc')).toMatch(/^[0-9a-f]{64}$/);
  });
});
