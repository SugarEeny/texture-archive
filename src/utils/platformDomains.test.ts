import { describe, it, expect } from 'vitest';
import {
  normalizeDomainChip,
  addDomainChip,
  removeDomainChip,
  commitPendingDomain,
  isSameDomains,
  isValidPendingDomain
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
