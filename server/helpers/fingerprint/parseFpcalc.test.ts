// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { parseFpcalcOutput } from './parseFpcalc';

describe('parseFpcalcOutput', () => {
  it('DURATION と FINGERPRINT を読む', () => {
    const r = parseFpcalcOutput('DURATION=478\nFINGERPRINT=1,2,3\n');
    expect(r).toEqual({ durationSec: 478, words: [1, 2, 3] });
  });

  it('符号なし 32bit を符号付きへ畳む（Int32 LE で保存するため）', () => {
    // 実際の出力には 2^31 を超える値が普通に現れる
    const r = parseFpcalcOutput('DURATION=1\nFINGERPRINT=4268648801,1647164144\n');
    expect(r!.words[0]).toBe(4268648801 | 0);
    expect(r!.words[0]).toBeLessThan(0);
    // ビット列としては元の値と同じ
    expect(r!.words[0] >>> 0).toBe(4268648801);
  });

  it('エラー時も exit code 0 なので、出力を見て失敗を判定する', () => {
    // fpcalc は入力を開けなくても exit 0 を返し ERROR 行を出すだけ
    expect(
      parseFpcalcOutput('ERROR: Could not open the input file (No such file or directory)')
    ).toBeNull();
    expect(
      parseFpcalcOutput(
        'ERROR: Could not open the input file (Invalid data found when processing input)'
      )
    ).toBeNull();
  });

  it('FINGERPRINT が無ければ null', () => {
    expect(parseFpcalcOutput('DURATION=478\n')).toBeNull();
  });

  it('FINGERPRINT が空なら null', () => {
    expect(parseFpcalcOutput('DURATION=478\nFINGERPRINT=\n')).toBeNull();
  });

  it('空の出力なら null', () => {
    expect(parseFpcalcOutput('')).toBeNull();
    expect(parseFpcalcOutput('   \n  ')).toBeNull();
  });

  it('DURATION が無い・0 でも指紋があれば返す（stdin 経由だと 0 になる）', () => {
    expect(parseFpcalcOutput('FINGERPRINT=1,2\n')).toEqual({ durationSec: 0, words: [1, 2] });
    expect(parseFpcalcOutput('DURATION=0\nFINGERPRINT=1,2\n')).toEqual({
      durationSec: 0,
      words: [1, 2]
    });
  });

  it('行の順序や余分な空白に影響されない', () => {
    expect(parseFpcalcOutput('FINGERPRINT=1,2\r\nDURATION=5\r\n')).toEqual({
      durationSec: 5,
      words: [1, 2]
    });
  });

  it('数値でない語が混ざっていたら null（壊れた出力を黙って通さない）', () => {
    expect(parseFpcalcOutput('DURATION=1\nFINGERPRINT=1,abc,3\n')).toBeNull();
  });
});
