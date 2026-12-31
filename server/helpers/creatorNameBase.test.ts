import { describe, expect, it } from 'vitest';
import { nameWithoutAnnouncement, looseNameBase } from './creatorNameBase';

describe('nameWithoutAnnouncement（末尾の告知を除いた名前）', () => {
  it.each([
    ['みずたま@C105 土曜東A-01a', 'みずたま'],
    ['みずたま＠C105土曜東Ａ０１ａ', 'みずたま'],
    ['みずたま@1日目東A01', 'みずたま'],
    ['みずたま@日曜 西 い-12b', 'みずたま'],
    ['みずたま@コミケ2日目', 'みずたま'],
    ['みずたま@冬コミ受かりました', 'みずたま'],
    ['みずたま@コミティア150 あ12a', 'みずたま'],
    ['みずたま@例大祭 A12a', 'みずたま'],
    ['みずたま＠お仕事募集中', 'みずたま'],
    ['みずたま@skeb募集中', 'みずたま'],
    ['みずたま@新刊委託中', 'みずたま'],
    ['みずたま C105日曜東A01a', 'みずたま'],
    ['みずたま【C105 土曜東A-01a】', 'みずたま'],
    ['みずたま(C105 2日目 東A-01a)', 'みずたま'],
    ['みずたま／お仕事募集中', 'みずたま'],
    ['みずたま🎨@C105 土曜東A-01a', 'みずたま🎨'],
    ['Mizu Tama@C105', 'Mizu Tama'],
    ['Mizu Tama C105', 'Mizu Tama'],
    ['みずたま(青)@C105', 'みずたま(青)'],
    ['みずたま@12/30 東A-01a', 'みずたま']
  ])('%s → %s', (name, expected) => {
    expect(nameWithoutAnnouncement(name)).toBe(expected);
  });

  it.each([
    'みずたま',
    'みずたま@水玉工房',
    'みずたま@mizutama_art',
    '@mizutama',
    '@C105',
    'C105',
    'お仕事募集中',
    'みずたま（青）',
    'ABC105',
    'コミケ大好きマン',
    '新刊まつり'
  ])('告知と言い切れない名前は変えない: %s', (name) => {
    expect(nameWithoutAnnouncement(name)).toBe(name);
  });

  it('NFC に揃え、前後の空白を落とす', () => {
    expect(nameWithoutAnnouncement(' か\u3099らす @C105 ')).toBe('がらす');
  });
});

describe('looseNameBase（候補を探すときだけ使う、@ より前）', () => {
  it.each([
    ['みずたま@水玉工房', 'みずたま'],
    ['みずたま＠mizutama_art', 'みずたま'],
    ['みずたま@C105 土曜東A-01a', 'みずたま'],
    ['みずたま', 'みずたま']
  ])('%s → %s', (name, expected) => {
    expect(looseNameBase(name)).toBe(expected);
  });

  it('@ から始まる名前は、空にせずそのまま返す', () => {
    expect(looseNameBase('@mizutama')).toBe('@mizutama');
  });
});
