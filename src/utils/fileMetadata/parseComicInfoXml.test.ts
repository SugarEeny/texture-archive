import { describe, expect, it } from 'vitest';
import { parseComicInfoXml } from './parseComicInfoXml';

describe('parseComicInfoXml', () => {
  it('Series を作品タイトル・シリーズ名に、Number を巻数に割り当てる', () => {
    const xml = `<?xml version="1.0"?>
      <ComicInfo>
        <Series>魔女の旅</Series>
        <Number>3</Number>
      </ComicInfo>`;

    const result = parseComicInfoXml(xml);

    expect(result).toMatchObject({
      source: 'comicinfo',
      title: '魔女の旅',
      seriesName: '魔女の旅',
      volNumber: 3
    });
  });

  it('Title は話サブタイトルなのでタイトルの別候補として持つ', () => {
    const xml = `<?xml version="1.0"?>
      <ComicInfo>
        <Series>魔女の旅</Series>
        <Title>第1話 出発</Title>
        <Publisher>さんぷる社</Publisher>
      </ComicInfo>`;

    const result = parseComicInfoXml(xml);

    expect(result?.title).toBe('魔女の旅');
    expect(result?.altTitle).toBe('第1話 出発');
    expect(result?.publisher).toBe('さんぷる社');
  });

  it('空要素は undefined として扱う', () => {
    const xml = `<?xml version="1.0"?>
      <ComicInfo>
        <Series>魔女の旅</Series>
        <Title>   </Title>
        <Publisher/>
        <Number/>
      </ComicInfo>`;

    const result = parseComicInfoXml(xml);

    expect(result?.altTitle).toBeUndefined();
    expect(result?.publisher).toBeUndefined();
    expect(result?.volNumber).toBeUndefined();
  });

  it('作者欄を元の役割表記付きで取り出し、カンマ区切りは分解する', () => {
    const xml = `<?xml version="1.0"?>
      <ComicInfo>
        <Series>魔女の旅</Series>
        <Writer>山田太郎, 佐藤次郎</Writer>
        <Penciller>鈴木花子</Penciller>
      </ComicInfo>`;

    const result = parseComicInfoXml(xml);

    expect(result?.creators).toEqual([
      { name: '山田太郎', sourceRole: 'Writer' },
      { name: '佐藤次郎', sourceRole: 'Writer' },
      { name: '鈴木花子', sourceRole: 'Penciller' }
    ]);
  });

  it('同じ人物が同じ役割で重複していても1件にまとめる', () => {
    const xml = `<?xml version="1.0"?>
      <ComicInfo>
        <Series>魔女の旅</Series>
        <Writer>山田太郎, 山田太郎</Writer>
      </ComicInfo>`;

    expect(parseComicInfoXml(xml)?.creators).toHaveLength(1);
  });

  it('Genre と Tags を1つのタグ候補列にまとめ、重複を除く', () => {
    const xml = `<?xml version="1.0"?>
      <ComicInfo>
        <Series>魔女の旅</Series>
        <Genre>ファンタジー, 冒険</Genre>
        <Tags>魔法, 冒険</Tags>
      </ComicInfo>`;

    expect(parseComicInfoXml(xml)?.tagNames).toEqual(['ファンタジー', '冒険', '魔法']);
  });

  it('Year/Month/Day を YYYY-MM-DD に組み立て、ゼロ埋めする', () => {
    const xml = `<?xml version="1.0"?>
      <ComicInfo><Series>S</Series><Year>2020</Year><Month>5</Month><Day>3</Day></ComicInfo>`;

    expect(parseComicInfoXml(xml)?.releaseDate).toBe('2020-05-03');
  });

  it('Year しか無ければ 1月1日に丸める', () => {
    const xml = `<?xml version="1.0"?><ComicInfo><Series>S</Series><Year>2020</Year></ComicInfo>`;

    expect(parseComicInfoXml(xml)?.releaseDate).toBe('2020-01-01');
  });

  it('Year が無ければ公開日を持たない', () => {
    const xml = `<?xml version="1.0"?><ComicInfo><Series>S</Series><Month>5</Month></ComicInfo>`;

    expect(parseComicInfoXml(xml)?.releaseDate).toBeUndefined();
  });

  it('ComicInfo でない XML や壊れた XML では null を返す', () => {
    expect(parseComicInfoXml('<?xml version="1.0"?><other/>')).toBeNull();
    expect(parseComicInfoXml('これは XML ではない <<<')).toBeNull();
    expect(parseComicInfoXml('')).toBeNull();
  });
});
