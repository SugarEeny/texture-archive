// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { replaceGaijiNotes } from './parseGaijiNote';

describe('replaceGaijiNotes', () => {
  it('U+XXXX 形式があればその文字に置換する', () => {
    expect(replaceGaijiNotes('※［＃「ゐ」、U+3090、10-5］の字')).toBe('ゐの字');
  });

  it('BMP 外（5桁 U+XXXXX）のコードポイントも置換できる', () => {
    const expected = `${String.fromCodePoint(0x2000b)}の字`;
    expect(replaceGaijiNotes('※［＃「一の逆さ」、U+2000B］の字')).toBe(expected);
  });

  it('面区点のみの場合は ※ を残して注記部分だけ除去する', () => {
    expect(replaceGaijiNotes('※［＃「てへん＋劣」、第3水準1-84-77］のまま')).toBe('※のまま');
  });

  it('1行に複数の外字注記があってもそれぞれ処理する', () => {
    expect(
      replaceGaijiNotes('※［＃「ゑ」、U+3091］と※［＃「くさかんむり／司」、第4水準2-86-24］')
    ).toBe('ゑと※');
  });

  it('外字注記が無い行はそのまま返す（※ 単体や通常注記は対象外）', () => {
    expect(replaceGaijiNotes('米印※はそのまま')).toBe('米印※はそのまま');
    expect(replaceGaijiNotes('注記［＃改ページ］は対象外')).toBe('注記［＃改ページ］は対象外');
  });
});
