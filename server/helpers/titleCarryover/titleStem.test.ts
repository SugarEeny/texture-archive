// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { buildTitleStem } from './titleStem';

describe('buildTitleStem 照合キー化', () => {
  it('英大文字と空白を畳んで小文字の連結にする', () => {
    expect(buildTitleStem('ONE PIECE')).toBe('onepiece');
  });
});

describe('buildTitleStem 末尾の巻表記', () => {
  it('末尾の裸数字を落として巻数違いが同じ幹になる', () => {
    expect(buildTitleStem('ONE PIECE 1')).toBe('onepiece');
    expect(buildTitleStem('ONE PIECE 2')).toBe('onepiece');
  });

  it('末尾の「前編」「後編」「上」を落とす', () => {
    expect(buildTitleStem('銀河鉄道の夜 前編')).toBe('銀河鉄道の夜');
    expect(buildTitleStem('銀河鉄道の夜 後編')).toBe('銀河鉄道の夜');
    expect(buildTitleStem('銀河鉄道の夜 上')).toBe('銀河鉄道の夜');
  });
});

describe('buildTitleStem 全角→ASCII 畳み込み', () => {
  it('全角数字を ASCII 扱いして末尾の巻数を落とす', () => {
    expect(buildTitleStem('ONE PIECE １')).toBe('onepiece');
    expect(buildTitleStem('鬼滅の刃 第３巻')).toBe('鬼滅の刃');
  });

  it('全角英字を ASCII へ畳む', () => {
    expect(buildTitleStem('ＯＮＥ　ＰＩＥＣＥ')).toBe('onepiece');
  });

  it('NFKC は全掛けしない（丸数字は数字に化けない）', () => {
    expect(buildTitleStem('ワンダー①')).toBe('わんだー①');
  });
});

describe('buildTitleStem 照合キー（カタカナ→ひらがな）', () => {
  it('カタカナをひらがなへ畳んで表記ゆれを吸収する', () => {
    expect(buildTitleStem('チェンソーマン')).toBe('ちぇんそーまん');
    expect(buildTitleStem('ちぇんそーまん')).toBe('ちぇんそーまん');
  });

  it('NFD の濁点付きカタカナも NFC 化してから畳む', () => {
    const nfd = 'バラード'.normalize('NFD');
    const nfc = 'バラード'.normalize('NFC');
    // 前提: NFD（ハ + 結合濁点）と NFC（バ）は別の文字列
    expect(nfd).not.toBe(nfc);
    expect(buildTitleStem(nfd)).toBe('ばらーど');
    expect(buildTitleStem(nfc)).toBe('ばらーど');
  });
});

describe('buildTitleStem 巻/話マーカーの除去', () => {
  it('「第3巻」を落とす', () => {
    expect(buildTitleStem('鬼滅の刃 第3巻')).toBe('鬼滅の刃');
    expect(buildTitleStem('鬼滅の刃 第12巻')).toBe('鬼滅の刃');
  });

  it('「第」なしの「12話」を落とす', () => {
    expect(buildTitleStem('進撃の巨人 12話')).toBe('進撃の巨人');
  });

  it('小数の「3.5話」を落とす', () => {
    expect(buildTitleStem('進撃の巨人 3.5話')).toBe('進撃の巨人');
  });

  it('「vol.3」を落とす（記号除去より先に掛かるので 3 が残らない）', () => {
    expect(buildTitleStem('BLEACH vol.3')).toBe('bleach');
  });

  it('「part 2」を落とす', () => {
    expect(buildTitleStem('BLEACH part 2')).toBe('bleach');
  });

  it('末尾でなくても「#5」「＃5」を落とす', () => {
    expect(buildTitleStem('よつばと #5 特装版')).toBe('よつばと特装版');
    expect(buildTitleStem('よつばと ＃5 特装版')).toBe('よつばと特装版');
  });

  it('括弧付きの「(3)」「［3］」を落とす', () => {
    expect(buildTitleStem('こちら葛飾区 (3) 特装版')).toBe('こちら葛飾区特装版');
    expect(buildTitleStem('こちら葛飾区 ［3］ 特装版')).toBe('こちら葛飾区特装版');
    expect(buildTitleStem('こちら葛飾区 (3)')).toBe('こちら葛飾区');
  });

  it('「上巻」「下巻」を落とす', () => {
    expect(buildTitleStem('風の谷 上巻')).toBe('風の谷');
    expect(buildTitleStem('風の谷 下巻')).toBe('風の谷');
  });
});

describe('buildTitleStem 全消えフォールバック', () => {
  it('マーカーだけのタイトルは空にせず、記号除去だけを掛けた文字列を返す', () => {
    expect(buildTitleStem('第1巻')).toBe('第1巻');
    expect(buildTitleStem('#3')).toBe('3');
  });

  it('記号だけのタイトルは空文字になる', () => {
    expect(buildTitleStem('---')).toBe('');
  });

  it('空文字入力は空文字を返す', () => {
    expect(buildTitleStem('')).toBe('');
  });
});
