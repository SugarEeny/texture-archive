import { describe, it, expect } from 'vitest';
import {
  normalizeDomainChip,
  addDomainChip,
  removeDomainChip,
  commitPendingDomain,
  isSameDomains,
  isValidPendingDomain,
  widenDomains,
  widerDomains
} from './platformDomains';

describe('normalizeDomainChip', () => {
  it('ホスト名はそのまま', () => {
    expect(normalizeDomainChip('example.com')).toBe('example.com');
  });

  it('前後の空白を落として小文字にする', () => {
    expect(normalizeDomainChip('  Example.COM  ')).toBe('example.com');
  });

  it('URL を丸ごと貼られてもホスト名だけ取り出す', () => {
    expect(normalizeDomainChip('https://example.com/shop?a=1')).toBe('example.com');
    expect(normalizeDomainChip('http://sub.example.net')).toBe('sub.example.net');
  });

  it('スキーム無しでパスが付いていてもホスト名だけにする', () => {
    expect(normalizeDomainChip('example.org/path/to')).toBe('example.org');
  });

  it('末尾のドットを落とす', () => {
    expect(normalizeDomainChip('example.com.')).toBe('example.com');
  });

  it('ポート番号は落とす（ドメイン一致にポートは関係しないため）', () => {
    expect(normalizeDomainChip('example.com:8443')).toBe('example.com');
    expect(normalizeDomainChip('https://example.com:8443/x')).toBe('example.com');
  });

  it('www. は落とさない（サーバー側の解決も落とさないため）', () => {
    expect(normalizeDomainChip('www.example.com')).toBe('www.example.com');
  });

  it('先頭の *. は落とす', () => {
    expect(normalizeDomainChip('*.example.com')).toBe('example.com');
    expect(normalizeDomainChip('https://*.example.com/')).toBe('example.com');
  });

  it('*. の後ろが 1 ラベルのもの・先頭以外の * は null（サーバーが受け付けない）', () => {
    expect(normalizeDomainChip('*.com')).toBeNull();
    expect(normalizeDomainChip('a.*.example.com')).toBeNull();
    expect(normalizeDomainChip('*')).toBeNull();
  });

  it('単一ラベルも許す（社内ホスト名などをサーバー側が受け付けるため）', () => {
    expect(normalizeDomainChip('localhost')).toBe('localhost');
  });

  it('空文字と空白だけは null', () => {
    expect(normalizeDomainChip('')).toBeNull();
    expect(normalizeDomainChip('   ')).toBeNull();
  });

  it('空白を含む文字列は null（ドメインとして解釈できない）', () => {
    expect(normalizeDomainChip('ex ample.com')).toBeNull();
  });

  it('ホスト名が取れない文字列は null', () => {
    expect(normalizeDomainChip('///')).toBeNull();
    expect(normalizeDomainChip('javascript:alert(1)')).toBeNull();
  });
});

describe('addDomainChip', () => {
  it('正規化してから末尾に足す', () => {
    expect(addDomainChip(['example.com'], 'https://example.net/shop')).toEqual([
      'example.com',
      'example.net'
    ]);
  });

  it('正規化した結果が同じなら増やさない（重複禁止）', () => {
    expect(addDomainChip(['example.com'], 'https://example.com/a')).toEqual(['example.com']);
  });

  it('解釈できない入力では増やさない', () => {
    expect(addDomainChip(['example.com'], '   ')).toEqual(['example.com']);
    expect(addDomainChip(['example.com'], '///')).toEqual(['example.com']);
  });
});

describe('removeDomainChip', () => {
  it('指定したドメインを消す', () => {
    expect(removeDomainChip(['example.com', 'example.net'], 'example.com')).toEqual([
      'example.net'
    ]);
  });

  it('無い値を指定しても壊れない', () => {
    expect(removeDomainChip(['example.com'], 'example.org')).toEqual(['example.com']);
  });
});

describe('commitPendingDomain', () => {
  it('入力途中の文字列も確定させる（Enter を押し忘れても消えないため）', () => {
    expect(commitPendingDomain(['example.com'], 'example.net')).toEqual([
      'example.com',
      'example.net'
    ]);
  });

  it('入力が空なら何も足さない', () => {
    expect(commitPendingDomain(['example.com'], '  ')).toEqual(['example.com']);
  });
});

describe('widerDomains', () => {
  it('サブドメインの登録には、先頭を除いたドメインを案として出す', () => {
    expect(widerDomains(['creator-a.example.net'])).toEqual(['example.net']);
    expect(widerDomains(['a.b.example.net'])).toEqual(['b.example.net']);
  });

  it('同じ案は 1 つにまとめ、並びを保つ', () => {
    expect(widerDomains(['a.example.net', 'x.example.org', 'b.example.net'])).toEqual([
      'example.net',
      'example.org'
    ]);
  });

  it('これ以上広げなくてよい登録には出さない', () => {
    // www. 付きは、そのままで人ごとのサブドメインを判定できる
    expect(widerDomains(['example.net', 'www.example.org', 'localhost'])).toEqual([]);
  });

  it('広げた先が既に登録されていれば出さない（www. 付きの登録も含む）', () => {
    expect(widerDomains(['a.example.net', 'example.net'])).toEqual([]);
    expect(widerDomains(['a.example.org', 'www.example.org'])).toEqual([]);
  });

  it('ほかのサイトまで含む広すぎる案は出さない', () => {
    expect(widerDomains(['example.co.jp', 'example.ne.jp', 'example.co.uk'])).toEqual([]);
    expect(widerDomains(['shop.example.co.jp'])).toEqual(['example.co.jp']);
  });

  it('IP アドレスには出さない', () => {
    expect(widerDomains(['192.168.1.1'])).toEqual([]);
  });
});

describe('widenDomains', () => {
  it('含まれる登録を、最初にあった位置で 1 つに置き換える', () => {
    expect(
      widenDomains(['example.org', 'a.example.net', 'example.jp', 'b.example.net'], 'example.net')
    ).toEqual(['example.org', 'example.net', 'example.jp']);
  });

  it('名前の末尾が同じだけの別のドメインは置き換えない', () => {
    expect(widenDomains(['a.example.net', 'my-example.net'], 'example.net')).toEqual([
      'example.net',
      'my-example.net'
    ]);
  });
});

describe('isSameDomains', () => {
  it('同じ並びの同じ内容なら同じ', () => {
    expect(isSameDomains(['example.com', 'example.net'], ['example.com', 'example.net'])).toBe(
      true
    );
  });

  it('件数や内容が違えば違う', () => {
    expect(isSameDomains(['example.com'], [])).toBe(false);
    expect(isSameDomains(['example.com'], ['example.net'])).toBe(false);
  });
});

describe('isValidPendingDomain', () => {
  it('未入力は妥当（入力途中でないだけ）', () => {
    expect(isValidPendingDomain('')).toBe(true);
    expect(isValidPendingDomain('   ')).toBe(true);
  });

  it('ドメインとして解釈できる入力は妥当', () => {
    expect(isValidPendingDomain('https://example.com/a')).toBe(true);
  });

  it('解釈できない入力は妥当でない（保存を止める）', () => {
    expect(isValidPendingDomain('ex ample.com')).toBe(false);
  });
});
