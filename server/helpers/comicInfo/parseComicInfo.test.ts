// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { parseComicInfo } from './parseComicInfo';

const XML_BASIC = `<?xml version="1.0" encoding="utf-8"?>
<ComicInfo>
  <Title>テスト作品</Title>
  <PageCount>3</PageCount>
  <Pages>
    <Page Image="0" Type="FrontCover" />
    <Page Image="1" DoublePage="true" Bookmark="第1話" />
    <Page Image="2" />
  </Pages>
</ComicInfo>`;

describe('parseComicInfo', () => {
  it('Page の Image / Type / DoublePage / Bookmark を抽出する', () => {
    const result = parseComicInfo(XML_BASIC);
    expect(result?.pages).toEqual([
      { image: 0, type: 'FrontCover', doublePage: false, bookmark: null },
      { image: 1, type: null, doublePage: true, bookmark: '第1話' },
      { image: 2, type: null, doublePage: false, bookmark: null }
    ]);
  });

  it('Manga=YesAndRightToLeft は右綴じとして返す', () => {
    const xml = `<ComicInfo><Manga>YesAndRightToLeft</Manga></ComicInfo>`;
    expect(parseComicInfo(xml)?.direction).toBe('rtl');
  });

  // 規格上、左綴じを明示する値は存在しない（Yes は「マンガだが方向未指定」）
  it('Manga が YesAndRightToLeft 以外なら direction は null', () => {
    for (const value of ['Yes', 'No', 'Unknown']) {
      const xml = `<ComicInfo><Manga>${value}</Manga></ComicInfo>`;
      expect(parseComicInfo(xml)?.direction).toBeNull();
    }
  });

  it('Manga 要素が無ければ direction は null', () => {
    expect(parseComicInfo('<ComicInfo></ComicInfo>')?.direction).toBeNull();
  });

  it('PageCount を数値で返す', () => {
    expect(parseComicInfo('<ComicInfo><PageCount>42</PageCount></ComicInfo>')?.pageCount).toBe(42);
  });

  it('PageCount が無い / 数値でなければ null', () => {
    expect(parseComicInfo('<ComicInfo></ComicInfo>')?.pageCount).toBeNull();
    expect(
      parseComicInfo('<ComicInfo><PageCount>abc</PageCount></ComicInfo>')?.pageCount
    ).toBeNull();
  });

  it('ComicInfo ルートが無ければ null を返す', () => {
    expect(parseComicInfo('<Other><Pages /></Other>')).toBeNull();
    expect(parseComicInfo('これは XML ではない')).toBeNull();
  });

  it('Bookmark の XML エスケープをデコードする', () => {
    const xml = `<ComicInfo><Pages><Page Image="0" Bookmark="&lt;序章&gt; A &amp; B" /></Pages></ComicInfo>`;
    expect(parseComicInfo(xml)?.pages[0]?.bookmark).toBe('<序章> A & B');
  });

  it('Image 属性が無い / 負の Page は捨てる', () => {
    const xml = `<ComicInfo><Pages>
      <Page Type="Story" />
      <Page Image="-1" />
      <Page Image="3" />
    </Pages></ComicInfo>`;
    expect(parseComicInfo(xml)?.pages.map((p) => p.image)).toEqual([3]);
  });

  describe('notes', () => {
    it('Notes のテキストを抽出する', () => {
      expect(parseComicInfo('<ComicInfo><Notes>hello</Notes></ComicInfo>')?.notes).toBe('hello');
    });

    it('Notes 要素が無ければ null', () => {
      expect(parseComicInfo('<ComicInfo></ComicInfo>')?.notes).toBeNull();
    });

    it('Notes が空要素 / 空文字なら null', () => {
      expect(parseComicInfo('<ComicInfo><Notes></Notes></ComicInfo>')?.notes).toBeNull();
      expect(parseComicInfo('<ComicInfo><Notes/></ComicInfo>')?.notes).toBeNull();
    });

    it('Notes の XML エスケープをデコードする', () => {
      const xml = `<ComicInfo><Notes>&lt;a&gt; A &amp; B</Notes></ComicInfo>`;
      expect(parseComicInfo(xml)?.notes).toBe('<a> A & B');
    });

    it('Notes の前後空白はトリムされる', () => {
      expect(parseComicInfo('<ComicInfo><Notes>  padded  </Notes></ComicInfo>')?.notes).toBe(
        'padded'
      );
    });
  });
});
