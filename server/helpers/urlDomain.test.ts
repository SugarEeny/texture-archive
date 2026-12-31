import { describe, it, expect } from 'vitest';
import {
  domainCandidates,
  extractHostname,
  normalizeDomainInput,
  normalizeLinkUrl
} from './urlDomain';

describe('normalizeLinkUrl', () => {
  it('前後の空白を除去してスキームを補完する', () => {
    expect(normalizeLinkUrl('  example.com/foo  ')).toBe('https://example.com/foo');
  });

  it('空文字・空白だけは null', () => {
    expect(normalizeLinkUrl('')).toBeNull();
    expect(normalizeLinkUrl('   ')).toBeNull();
  });

  it('http / https はそのまま受け入れる', () => {
    expect(normalizeLinkUrl('https://example.com/foo')).toBe('https://example.com/foo');
    expect(normalizeLinkUrl('http://example.com/foo')).toBe('http://example.com/foo');
  });

  it('ホスト名は小文字化されるがパスの大文字小文字は保持する', () => {
    expect(normalizeLinkUrl('HTTP://EXAMPLE.COM/Foo')).toBe('http://example.com/Foo');
    expect(normalizeLinkUrl('https://Example.com/Foo?Bar=Baz')).toBe(
      'https://example.com/Foo?Bar=Baz'
    );
  });

  it('http / https 以外のスキームは null', () => {
    // XSS 経路になるため、リンクとして保存させない
    expect(normalizeLinkUrl('javascript:alert(1)')).toBeNull();
    expect(normalizeLinkUrl('JavaScript:alert(1)')).toBeNull();
    expect(normalizeLinkUrl('data:text/html,<script>')).toBeNull();
    expect(normalizeLinkUrl('file:///etc/passwd')).toBeNull();
    expect(normalizeLinkUrl('ftp://example.com/a')).toBeNull();
  });

  it('パースできない文字列は null', () => {
    expect(normalizeLinkUrl('https://')).toBeNull();
    expect(normalizeLinkUrl('http://[')).toBeNull();
  });

  it('パス中のコロンをスキームと誤検出しない', () => {
    // 素朴な includes('://') 判定では落ちないが、コロン単独の検出だと壊れるケース
    expect(normalizeLinkUrl('example.com/a:b')).toBe('https://example.com/a:b');
  });
});

describe('extractHostname', () => {
  it('正規化済み URL からホスト名を取り出す', () => {
    expect(extractHostname('https://creator.example.net/posts/1')).toBe('creator.example.net');
  });

  it('ホスト名は小文字で返す', () => {
    expect(extractHostname('HTTPS://WWW.Example.ORG/users/1')).toBe('www.example.org');
  });

  it('末尾のドットは除去する', () => {
    expect(extractHostname('https://example.com./foo')).toBe('example.com');
  });

  it('IP アドレスはそのまま返す', () => {
    expect(extractHostname('http://192.168.1.1:8080/a')).toBe('192.168.1.1');
    expect(extractHostname('http://[::1]:3000/a')).toBe('[::1]');
  });

  it('パースできない文字列は null', () => {
    expect(extractHostname('')).toBeNull();
    expect(extractHostname('example.com/foo')).toBeNull();
    expect(extractHostname('not a url')).toBeNull();
  });
});

describe('domainCandidates', () => {
  it('完全一致から左のラベルを1つずつ削り、それぞれに www. 付きの登録を続けた候補列を作る', () => {
    expect(domainCandidates('creator.example.net')).toEqual([
      'creator.example.net',
      'www.creator.example.net',
      'example.net',
      'www.example.net',
      'net'
    ]);
    expect(domainCandidates('example.com')).toEqual(['example.com', 'www.example.com', 'com']);
  });

  it('www. で始まるホスト名に www. を重ねない', () => {
    expect(domainCandidates('www.example.org')).toEqual(['www.example.org', 'example.org', 'org']);
  });

  it('ラベルが1つなら自身のみ', () => {
    expect(domainCandidates('localhost')).toEqual(['localhost']);
  });

  it('IP アドレスは分割しない', () => {
    // 192.168.1.1 を 168.1.1 / 1.1 と引き当てても意味が無い
    expect(domainCandidates('192.168.1.1')).toEqual(['192.168.1.1']);
    expect(domainCandidates('[::1]')).toEqual(['[::1]']);
    expect(domainCandidates('[2001:db8::1]')).toEqual(['[2001:db8::1]']);
  });

  it('数字を含むホスト名でも IPv4 でなければ分割する', () => {
    expect(domainCandidates('1.2.3')).toEqual(['1.2.3', 'www.1.2.3', '2.3', 'www.2.3', '3']);
  });

  it('空文字は空配列', () => {
    expect(domainCandidates('')).toEqual([]);
    expect(domainCandidates('   ')).toEqual([]);
  });

  it('大文字・末尾のドットを吸収する', () => {
    expect(domainCandidates('WWW.Example.ORG.')).toEqual(['www.example.org', 'example.org', 'org']);
  });
});

describe('normalizeDomainInput', () => {
  it('URL を丸ごと貼られてもホスト名だけ取り出す', () => {
    expect(normalizeDomainInput('https://example.com/foo')).toBe('example.com');
    expect(normalizeDomainInput('http://www.example.org/users/1?a=b')).toBe('www.example.org');
    expect(normalizeDomainInput('example.com/foo')).toBe('example.com');
  });

  it('素のホスト名は trim + 小文字化して返す', () => {
    expect(normalizeDomainInput('EXAMPLE.COM')).toBe('example.com');
    expect(normalizeDomainInput('  example.com  ')).toBe('example.com');
  });

  it('www. は除去しない', () => {
    // 入力したとおりに保存する。www. 付きの登録も利用側の domainCandidates が見るので、
    // 残しても引き当ては失敗しない
    expect(normalizeDomainInput('www.example.com')).toBe('www.example.com');
  });

  it('先頭の *. は落とす（すべてのサブドメインは、親の登録だけで判定できる）', () => {
    expect(normalizeDomainInput('*.example.com')).toBe('example.com');
    expect(normalizeDomainInput('https://*.example.com/')).toBe('example.com');
  });

  it('*. の後ろが 1 ラベルなら広すぎるので null。先頭以外の * も null', () => {
    expect(normalizeDomainInput('*.com')).toBeNull();
    expect(normalizeDomainInput('a.*.example.com')).toBeNull();
    expect(normalizeDomainInput('*')).toBeNull();
  });

  it('末尾のドット・先頭末尾のスラッシュを除去する', () => {
    expect(normalizeDomainInput('example.com.')).toBe('example.com');
    expect(normalizeDomainInput('example.com/')).toBe('example.com');
    expect(normalizeDomainInput('/example.com/')).toBe('example.com');
  });

  it('. を含まない単一ラベルは許可する', () => {
    expect(normalizeDomainInput('localhost')).toBe('localhost');
  });

  it('IPv4 リテラルは受け付ける', () => {
    expect(normalizeDomainInput('192.168.1.10')).toBe('192.168.1.10');
  });

  it('ドメインとして成立しない文字列は null', () => {
    expect(normalizeDomainInput('')).toBeNull();
    expect(normalizeDomainInput('   ')).toBeNull();
    expect(normalizeDomainInput('a b')).toBeNull();
    expect(normalizeDomainInput('a..b')).toBeNull();
    expect(normalizeDomainInput('.example.com')).toBeNull();
    expect(normalizeDomainInput('example.com:8080')).toBeNull();
    expect(normalizeDomainInput('[::1]')).toBeNull();
  });

  it('制御文字を含む入力は null（URL が黙って除去するのを許さない）', () => {
    expect(normalizeDomainInput('exa\tmple.com')).toBeNull();
    expect(normalizeDomainInput('exa\nmple.com')).toBeNull();
  });

  it('http / https 以外のスキームは null', () => {
    expect(normalizeDomainInput('javascript:alert(1)')).toBeNull();
    expect(normalizeDomainInput('ftp://example.com')).toBeNull();
  });

  it('非 ASCII ドメインは punycode 化して返す', () => {
    // URL の IDNA 変換に委ねる。extractHostname も同じ表現になるため、
    // マスタに登録された値とリンクのホスト名がそのまま突き合わせられる
    expect(normalizeDomainInput('日本語.example.jp')).toBe('xn--wgv71a119e.example.jp');
    expect(normalizeDomainInput('https://日本語.example.jp/foo')).toBe('xn--wgv71a119e.example.jp');
  });
});
