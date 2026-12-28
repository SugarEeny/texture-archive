// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { decodeAozoraText } from './decodeText';

describe('decodeAozoraText', () => {
  it('UTF-8 バイト列をそのままデコードする', () => {
    const data = new TextEncoder().encode('青空文庫のテキスト');
    expect(decodeAozoraText(data)).toBe('青空文庫のテキスト');
  });

  it('UTF-8 BOM があれば BOM を除去して UTF-8 としてデコードする', () => {
    const body = new TextEncoder().encode('テスト');
    const data = new Uint8Array([0xef, 0xbb, 0xbf, ...body]);
    expect(decodeAozoraText(data)).toBe('テスト');
  });

  it('UTF-8 として不正なバイト列は Shift_JIS としてデコードする', () => {
    // Shift_JIS: 「あ」= 0x82 0xA0 / 「日本語」= 0x93FA 0x967B 0x8CEA
    expect(decodeAozoraText(new Uint8Array([0x82, 0xa0]))).toBe('あ');
    expect(
      decodeAozoraText(new Uint8Array([0x93, 0xfa, 0x96, 0x7b, 0x8c, 0xea]))
    ).toBe('日本語');
  });

  it('CRLF / CR を LF に正規化する', () => {
    const data = new TextEncoder().encode('行1\r\n行2\r行3\n行4');
    expect(decodeAozoraText(data)).toBe('行1\n行2\n行3\n行4');
  });

  it('NFD（結合文字）を NFC に正規化する', () => {
    // ソース直書きの NFD リテラルは編集経路で NFC 化され得るため明示構築する
    const nfd = 'が'.normalize('NFD');
    expect(nfd).not.toBe('が');
    const data = new TextEncoder().encode(nfd);
    expect(decodeAozoraText(data)).toBe('が');
  });
});
