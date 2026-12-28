import { describe, it, expect } from 'vitest';
import { toMatchKey, startsWithKey, includesKey, includesMatch } from './kanaMatch';

describe('toMatchKey', () => {
  it('カタカナとひらがなを同じキーへ畳む', () => {
    expect(toMatchKey('ハルタ')).toBe(toMatchKey('はるた'));
  });

  it('英字の大小を無視する', () => {
    expect(toMatchKey('Haruta')).toBe(toMatchKey('haruta'));
  });

  it('NFD 入力が NFC 保存名に一致する', () => {
    // 保存側は NFC。macOS のファイル名由来（NFD）を貼られても同じキーになる必要がある
    const nfd = 'バラード'.normalize('NFD');
    const nfc = 'バラード'.normalize('NFC');
    expect(nfd).not.toBe(nfc);

    expect(toMatchKey(nfd)).toBe(toMatchKey(nfc));
  });

  it('長音符と記号は畳まない', () => {
    // ー(U+30FC) や ・ に対応するひらがなが無いので、範囲外に置いて素通しする
    expect(toMatchKey('ラーメン・スープ')).toBe('らーめん・すーぷ');
  });

  it('空文字を渡しても落ちない', () => {
    expect(toMatchKey('')).toBe('');
  });
});

describe('startsWithKey', () => {
  it('前方一致なら true', () => {
    // 「ハルタ」で保存名「はるたゆうき」が引ける
    expect(startsWithKey(toMatchKey('はるたゆうき'), toMatchKey('ハルタ'))).toBe(true);
  });

  it('先頭以外に含むだけなら false', () => {
    expect(startsWithKey(toMatchKey('しんはるた'), toMatchKey('ハルタ'))).toBe(false);
  });
});

describe('includesKey', () => {
  it('先頭以外に含んでいても true', () => {
    expect(includesKey(toMatchKey('しんはるた'), toMatchKey('ハルタ'))).toBe(true);
  });

  it('ひらがなクエリでカタカナ保存名が引ける', () => {
    expect(includesKey(toMatchKey('ハルタユウキ'), toMatchKey('はるた'))).toBe(true);
  });

  it('含まなければ false', () => {
    expect(includesKey(toMatchKey('はるたゆうき'), toMatchKey('サトウ'))).toBe(false);
  });
});

describe('includesMatch', () => {
  it('ひらがなクエリでカタカナの文字列が当たる', () => {
    expect(includesMatch('ファンタジー', 'ふぁんた')).toBe(true);
  });

  it('カタカナクエリでひらがなの文字列が当たる', () => {
    expect(includesMatch('ほのぼの', 'ノボ')).toBe(true);
  });

  it('英字の大小と NFD/NFC の違いを無視する', () => {
    expect(includesMatch('Sci-Fi', 'sci')).toBe(true);
    expect(includesMatch('バラード'.normalize('NFD'), 'ばら')).toBe(true);
  });

  it('空のクエリは常に当たる', () => {
    expect(includesMatch('なんでも', '')).toBe(true);
  });

  it('含まなければ false', () => {
    expect(includesMatch('ファンタジー', 'ほらー')).toBe(false);
  });
});
