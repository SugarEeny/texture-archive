// @vitest-environment node
import { describe, it, expect } from 'vitest';
import path from 'path';
import {
  parsePdfinfoPages,
  parsePdfimagesSizes,
  getPdfPageCount,
  getPdfPageImageSizes
} from './pdfInfo';

const FIXTURE_PDF = path.resolve(__dirname, '../../test/fixtures/sample.pdf');

describe('parsePdfinfoPages', () => {
  it('Pages: 行から枚数を返す', () => {
    const stdout = ['Creator:   GPL Ghostscript', 'Pages:          2', 'Encrypted:      no'].join(
      '\n'
    );
    expect(parsePdfinfoPages(stdout)).toBe(2);
  });

  it('Pages: が無ければ 0 を返す', () => {
    expect(parsePdfinfoPages('Creator: foo\nEncrypted: no\n')).toBe(0);
  });

  it('スペースが多くても正しく取得できる', () => {
    expect(parsePdfinfoPages('Pages:          10\n')).toBe(10);
  });
});

describe('parsePdfimagesSizes', () => {
  it('各ページの最大画像サイズ（長辺優先）を返す', () => {
    // page 1: 200x300 と 100x50 → 長辺 300 の 200x300 が勝つ
    // page 2: 1000x700
    const stdout = [
      'page   num  type   width height color comp bpc  enc interp  object ID x-ppi y-ppi size ratio',
      '--------------------------------------------------------------------------------------------',
      '   1     0 image     200   300  gray    1   8  jpeg   no     8  0    72    72  398B 0.7%',
      '   1     1 image     100    50  rgb     3   8  jpeg   no     9  0    72    72   10B 0.1%',
      '   2     0 image    1000   700  rgb     3   8  jpeg   no    12  0   144   144  50KB 1.0%'
    ].join('\n');
    const result = parsePdfimagesSizes(stdout);
    expect(result.get(1)).toEqual({ width: 200, height: 300 });
    expect(result.get(2)).toEqual({ width: 1000, height: 700 });
  });

  it('ヘッダ行と区切り行を無視する', () => {
    const stdout = [
      'page   num  type   width height color comp bpc  enc interp  object ID x-ppi y-ppi size ratio',
      '--------------------------------------------------------------------------------------------',
      '   1     0 image     800   600  rgb     3   8  jpeg   no     8  0    72    72  10KB 1.0%'
    ].join('\n');
    const result = parsePdfimagesSizes(stdout);
    expect(result.size).toBe(1);
    expect(result.get(1)).toEqual({ width: 800, height: 600 });
  });

  it('画像なし（テキスト/ベクター）PDF は空の Map を返す', () => {
    const stdout = [
      'page   num  type   width height color comp bpc  enc interp  object ID x-ppi y-ppi size ratio',
      '--------------------------------------------------------------------------------------------'
    ].join('\n');
    expect(parsePdfimagesSizes(stdout).size).toBe(0);
  });
});

// ── integration（poppler バイナリ使用） ─────────────────────────

describe('getPdfPageCount', () => {
  it('fixture PDF のページ数を返す', async () => {
    const count = await getPdfPageCount(FIXTURE_PDF);
    expect(count).toBe(2);
  });
});

describe('getPdfPageImageSizes', () => {
  it('fixture PDF の各ページのネイティブ寸法を返す', async () => {
    const sizes = await getPdfPageImageSizes(FIXTURE_PDF);
    // fixture は 200x300 の 2 ページ
    expect(sizes.get(1)).toEqual({ width: 200, height: 300 });
    expect(sizes.get(2)).toEqual({ width: 200, height: 300 });
  });
});
