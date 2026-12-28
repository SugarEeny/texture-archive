// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { decodeCsvBytes } from './decodeCsv';
import { HttpError } from '../HttpError';

/** 文字列を UTF-8 のバイト列にする（テストの意図を「バイト列を渡している」と読ませるため） */
function utf8(text: string): Uint8Array {
  return new Uint8Array(Buffer.from(text, 'utf8'));
}

describe('decodeCsvBytes', () => {
  it('BOM の有無で結果が変わらない', () => {
    expect(decodeCsvBytes(utf8('id,title\r\n1,SF'))).toBe('id,title\r\n1,SF');
    expect(decodeCsvBytes(utf8('﻿id,title\r\n1,SF'))).toBe('id,title\r\n1,SF');
  });

  it('BOM が二重に付いていても先頭から全て剥がす', () => {
    // 表計算を経由すると BOM 付きファイルへさらに BOM が足されることがある。
    // 残ると最初の列名に貼り付いて「id 列がありません」という無関係なエラーに化ける
    expect(decodeCsvBytes(utf8('﻿﻿﻿id,title'))).toBe('id,title');
  });

  it('日本語と絵文字をそのまま読む', () => {
    expect(decodeCsvBytes(utf8('id,title\r\n1,ばらーど🎵'))).toBe('id,title\r\n1,ばらーど🎵');
  });

  it('Shift_JIS のバイト列は 400 で保存形式を案内する', () => {
    // 「タグ」の CP932 表現。0x83 は UTF-8 では継続バイトなので先頭に来られない
    const cp932 = new Uint8Array([0x69, 0x64, 0x0a, 0x83, 0x5e, 0x83, 0x4f]);
    expect(() => decodeCsvBytes(cp932)).toThrow(HttpError);
    expect(() => decodeCsvBytes(cp932)).toThrow(/CSV UTF-8（コンマ区切り）/);
  });

  it('UTF-16 は LE / BE のどちらも専用メッセージで弾く', () => {
    expect(() => decodeCsvBytes(new Uint8Array([0xff, 0xfe, 0x69, 0x00]))).toThrow(
      /UTF-16 のファイルです/
    );
    expect(() => decodeCsvBytes(new Uint8Array([0xfe, 0xff, 0x00, 0x69]))).toThrow(
      /UTF-16 のファイルです/
    );
  });

  it('xlsx（ZIP）は専用メッセージで弾く', () => {
    // PK\x03\x04 は UTF-8 として妥当に読めてしまうので、デコードより先に判定する必要がある
    const zip = new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0x14, 0x00]);
    expect(() => decodeCsvBytes(zip)).toThrow(/\.xlsx は読めません/);
  });

  it('空のバイト列と BOM だけのファイルはどちらも「ファイルが空です」', () => {
    expect(() => decodeCsvBytes(new Uint8Array([]))).toThrow('ファイルが空です');
    expect(() => decodeCsvBytes(utf8('﻿'))).toThrow('ファイルが空です');
    expect(() => decodeCsvBytes(utf8('\r\n\r\n'))).toThrow('ファイルが空です');
  });

  it('途中の BOM は行番号付きで弾く', () => {
    expect(() => decodeCsvBytes(utf8('id,title\n1,﻿SF'))).toThrow(
      'ファイルの途中に BOM が含まれています（2行目）'
    );
  });

  it('置換文字を含む入力は行番号付きで弾く', () => {
    // 別のツールが一度化けさせた後に UTF-8 で保存したファイル。fatal デコードは通ってしまう
    expect(() => decodeCsvBytes(utf8('id,title\n1,a�b'))).toThrow(/2行目に不明な文字があります/);
  });

  it('弾くときは必ず 400 を返す', () => {
    const cases = [new Uint8Array([]), new Uint8Array([0xff, 0xfe]), new Uint8Array([0x83, 0x5e])];
    for (const bytes of cases) {
      try {
        decodeCsvBytes(bytes);
        throw new Error('例外が投げられなかった');
      } catch (e) {
        expect((e as HttpError).status).toBe(400);
      }
    }
  });
});
