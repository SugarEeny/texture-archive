// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { toMatchKey } from './matchKey';

/**
 * `src/utils/kanaMatch.ts` の `toMatchKey` と同一変換であることを固定するパリティテスト。
 * サーバ側テストからフロントの `src/` を import しないため、期待値はリテラルで書く。
 */
describe('toMatchKey は kanaMatch.toMatchKey と同一', () => {
  it.each([
    ['ガールズバンド', 'がーるずばんど'],
    ['ヴァイオレット', 'ゔぁいおれっと'],
    ['ソード', 'そーど'],
    ['ヶ', 'ゖ'],
    ['ァ', 'ぁ'],
    ['ABC', 'abc'],
    ['ひらがな', 'ひらがな']
  ])('%s → %s', (input, expected) => {
    expect(toMatchKey(input)).toBe(expected);
  });

  it('NFD の「バ」を NFC 化してから畳み、NFC の「ば」と一致する', () => {
    const nfd = 'バ'.normalize('NFD');
    expect(nfd).not.toBe('バ');
    expect(toMatchKey(nfd)).toBe(toMatchKey('ば'));
  });
});
