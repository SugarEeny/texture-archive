import { describe, it, expect } from 'vitest';
import { parseTaRef, formatTaRef, buildTaImageMarkdown, isSafeHref, pickerRef } from './taRef';
import type { TaRef } from './taRef';

describe('parseTaRef', () => {
  it.each([
    ['ta:page/1', { kind: 'page', page: 1 }],
    ['ta:page/12', { kind: 'page', page: 12 }],
    ['ta:file/0', { kind: 'file', fileIndex: 0 }],
    ['ta:file/3', { kind: 'file', fileIndex: 3 }]
  ] as [string, TaRef][])('%s を解釈する', (url, expected) => {
    expect(parseTaRef(url)).toEqual(expected);
  });

  it.each([
    ['スキーム区切りが違う', 'ta://page/12'],
    ['クエリが付く', 'ta:page/12?x=1'],
    ['末尾スラッシュが付く', 'ta:page/12/'],
    ['スキームが大文字', 'TA:page/12'],
    ['番号が無い', 'ta:page/'],
    ['負数', 'ta:page/-1'],
    ['小数', 'ta:page/1.5'],
    ['種別の綴りが違う', 'ta:pages/1'],
    ['外部 URL', 'https://example.com/x.png'],
    ['空文字', ''],
    ['先頭に空白が付く', ' ta:page/1'],
    ['file が負数', 'ta:file/-1'],
    ['アンカーが付く', 'ta:page/1#top']
  ])('%s（%s）は null', (_name, url) => {
    expect(parseTaRef(url)).toBeNull();
  });

  it('page は 1 始まりなので 0 は null', () => {
    expect(parseTaRef('ta:page/0')).toBeNull();
  });

  it('file は 0 始まりなので 0 を受け付ける', () => {
    expect(parseTaRef('ta:file/0')).toEqual({ kind: 'file', fileIndex: 0 });
  });

  it.each(['ta:page/99999999999999999999', 'ta:file/99999999999999999999'])(
    '安全な整数を超える %s は null',
    (url) => {
      expect(parseTaRef(url)).toBeNull();
    }
  );

  it('0 埋めされた番号は数値として解釈する', () => {
    expect(parseTaRef('ta:page/007')).toEqual({ kind: 'page', page: 7 });
  });
});

describe('formatTaRef', () => {
  it('page 参照を文字列に戻す', () => {
    expect(formatTaRef({ kind: 'page', page: 12 })).toBe('ta:page/12');
  });

  it('file 参照を文字列に戻す', () => {
    expect(formatTaRef({ kind: 'file', fileIndex: 0 })).toBe('ta:file/0');
  });

  it('parseTaRef と往復できる', () => {
    expect(parseTaRef(formatTaRef({ kind: 'file', fileIndex: 3 }))).toEqual({
      kind: 'file',
      fileIndex: 3
    });
  });
});

describe('buildTaImageMarkdown', () => {
  it('alt 付きの画像記法を組み立てる', () => {
    expect(buildTaImageMarkdown({ kind: 'page', page: 12 }, '表紙')).toBe('![表紙](ta:page/12)');
  });

  it('alt が空なら空の alt で組み立てる', () => {
    expect(buildTaImageMarkdown({ kind: 'page', page: 1 }, '')).toBe('![](ta:page/1)');
  });

  it('alt 内の ] を落として画像構文の途中終了を防ぐ', () => {
    expect(buildTaImageMarkdown({ kind: 'file', fileIndex: 3 }, '本編]です')).toBe(
      '![本編です](ta:file/3)'
    );
  });

  it.each([
    ['LF', '前\n後'],
    ['CR', '前\r後'],
    ['CRLF', '前\r\n後']
  ])('alt 内の改行（%s）を落とす', (_name, alt) => {
    expect(buildTaImageMarkdown({ kind: 'page', page: 2 }, alt)).toBe('![前後](ta:page/2)');
  });

  it('] と改行が混在しても全て落とす', () => {
    expect(buildTaImageMarkdown({ kind: 'file', fileIndex: 1 }, 'a]b\nc]d')).toBe(
      '![abcd](ta:file/1)'
    );
  });
});

describe('isSafeHref', () => {
  it.each([
    ['https', 'https://example.com'],
    ['http', 'http://example.com'],
    ['mailto', 'mailto:a@b.c'],
    ['絶対パス', '/relative/path'],
    ['相対パス', './rel'],
    ['アンカー', '#anchor'],
    ['クエリのみ', '?q=1'],
    ['空文字', ''],
    ['スキームが大文字の https', 'HTTPS://example.com'],
    ['コロンを含む相対パス', '/a/b:c']
  ])('%s は許可する', (_name, url) => {
    expect(isSafeHref(url)).toBe(true);
  });

  it.each([
    ['javascript', 'javascript:alert(1)'],
    ['大小混在の javascript', 'JavaScript:alert(1)'],
    ['先頭空白付きの javascript', '  javascript:alert(1)'],
    ['タブ混入の javascript', 'java\tscript:alert(1)'],
    ['改行混入の javascript', 'java\nscript:alert(1)'],
    ['復帰混入の javascript', 'java\rscript:alert(1)'],
    ['先頭に制御文字が付く javascript', '\x01javascript:alert(1)'],
    ['data', 'data:text/html,<script>'],
    ['vbscript', 'vbscript:msgbox'],
    ['blob', 'blob:https://example.com/1234'],
    ['file', 'file:///etc/passwd']
  ])('%s は拒否する', (_name, url) => {
    expect(isSafeHref(url)).toBe(false);
  });
});

describe('ta:content 参照', () => {
  it.each([
    [
      'ta:content/7/file/0',
      { kind: 'content', contentId: 7, inner: { kind: 'file', fileIndex: 0 } }
    ],
    ['ta:content/7/page/3', { kind: 'content', contentId: 7, inner: { kind: 'page', page: 3 } }]
  ] as [string, TaRef][])('%s を解釈し、往復できる', (url, expected) => {
    expect(parseTaRef(url)).toEqual(expected);
    expect(formatTaRef(expected)).toBe(url);
  });

  it.each([
    'ta:content/0/file/0',
    'ta:content/7/page/0',
    'ta:content/7/file/0?x=1',
    'ta:content/7/file/0/',
    'ta:content/-1/file/0',
    'ta:content/99999999999999999999/file/0',
    'ta:content/7/file/99999999999999999999',
    'ta:content/7/other/1',
    'ta:content/7',
    'ta:content//file/1'
  ])('%s は null', (url) => {
    expect(parseTaRef(url)).toBeNull();
  });
});

describe('pickerRef', () => {
  it('refContentId が無ければ inner をそのまま返す（記事の作品自身は短い形）', () => {
    expect(pickerRef({ kind: 'page', page: 3 })).toEqual({ kind: 'page', page: 3 });
    expect(formatTaRef(pickerRef({ kind: 'page', page: 3 }))).toBe('ta:page/3');
    expect(formatTaRef(pickerRef({ kind: 'file', fileIndex: 0 }, undefined))).toBe('ta:file/0');
  });

  it('refContentId があれば content 参照で包む（家族の別の作品）', () => {
    const ref = pickerRef({ kind: 'file', fileIndex: 0 }, 9);
    expect(ref).toEqual({ kind: 'content', contentId: 9, inner: { kind: 'file', fileIndex: 0 } });
    expect(formatTaRef(ref)).toBe('ta:content/9/file/0');
    expect(formatTaRef(pickerRef({ kind: 'page', page: 2 }, 9))).toBe('ta:content/9/page/2');
  });

  it('buildTaImageMarkdown を通した断片を parseTaRef で読み直すと元に戻る（往復）', () => {
    const refs: TaRef[] = [
      pickerRef({ kind: 'page', page: 3 }),
      pickerRef({ kind: 'file', fileIndex: 4 }),
      pickerRef({ kind: 'page', page: 3 }, 9),
      pickerRef({ kind: 'file', fileIndex: 0 }, 12)
    ];
    for (const ref of refs) {
      const md = buildTaImageMarkdown(ref, 'alt');
      const url = /\]\((.+)\)$/.exec(md)?.[1] ?? '';
      expect(parseTaRef(url)).toEqual(ref);
    }
  });
});
