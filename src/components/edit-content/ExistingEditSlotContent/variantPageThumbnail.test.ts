import { describe, it, expect, afterEach } from 'vitest';
import {
  imagePageNumber,
  pagePreviewUrl,
  imageFilePageEntries,
  pdfPageEntries
} from './variantPageThumbnail';
import { registerPageVersion } from '../../../services/api';
import type { ArchiveEntry, ContentDetailFile } from '../../../types/ui';

const entries: ArchiveEntry[] = [
  { name: 'cover.jpg', size: 100 },
  { name: 'readme.txt', size: 50 },
  { name: 'page01.png', size: 200 },
  { name: 'page02.jpg', size: 180 }
];

describe('imagePageNumber', () => {
  it('画像エントリのみを対象に 1-based ページ番号を返す（非画像はスキップ）', () => {
    // cover.jpg → 画像 → 位置 0 → page 1
    expect(imagePageNumber(entries, 'cover.jpg')).toBe(1);
  });

  it('非画像（txt）の後の画像は正しいページ番号になる', () => {
    // 画像のみ絞ると: [cover.jpg, page01.png, page02.jpg]
    // page01.png → 位置 1 → page 2
    expect(imagePageNumber(entries, 'page01.png')).toBe(2);
  });

  it('存在しないエントリ名は null を返す', () => {
    expect(imagePageNumber(entries, 'notfound.jpg')).toBeNull();
  });

  it('非画像エントリ名は null を返す', () => {
    expect(imagePageNumber(entries, 'readme.txt')).toBeNull();
  });
});

describe('pagePreviewUrl', () => {
  afterEach(() => {
    // pageVersions Map はモジュール共有のため、テスト後にリセット相当のために
    // 使用した id と異なる id を次テストで使う設計（42/1/99 で分離）
  });

  it('q=light の URL を返す（版未登録）', () => {
    expect(pagePreviewUrl(42, 3)).toBe('/api/contents/42/page/3?q=light');
  });

  it('contentId=1 page=1 でも正しい URL（版未登録）', () => {
    expect(pagePreviewUrl(1, 1)).toBe('/api/contents/1/page/1?q=light');
  });

  it('registerPageVersion 登録後は v= トークン付き URL を返す（編集ページのキャッシュバスト）', () => {
    const iso = '2026-06-13T00:00:00.000Z';
    const expectedV = String(Date.parse(iso));
    registerPageVersion(99, iso);
    expect(pagePreviewUrl(99, 2)).toBe(`/api/contents/99/page/2?q=light&v=${expectedV}`);
  });
});

describe('imageFilePageEntries', () => {
  const files: ContentDetailFile[] = [
    { fileIndex: 0, fileName: 'img1.jpg', length: null, fileSize: 1024 },
    { fileIndex: 1, fileName: 'readme.txt', length: null, fileSize: 50 },
    { fileIndex: 2, fileName: 'img2.png', length: null, fileSize: 2048 }
  ];

  it('画像ファイルのみを返し page は fileIndex 昇順の 1-based 位置（非画像は除外するが page 番号はフルリスト基準）', () => {
    expect(imageFilePageEntries(files)).toEqual([
      { name: 'img1.jpg', size: 1024, page: 1 },
      { name: 'img2.png', size: 2048, page: 3 }
    ]);
  });

  it('fileIndex が不連続・未整列でも正しいソート順と page 番号', () => {
    const unsorted: ContentDetailFile[] = [
      { fileIndex: 2, fileName: 'img_b.jpg', length: null, fileSize: 200 },
      { fileIndex: 0, fileName: 'img_a.jpg', length: null, fileSize: 100 }
    ];
    expect(imageFilePageEntries(unsorted)).toEqual([
      { name: 'img_a.jpg', size: 100, page: 1 },
      { name: 'img_b.jpg', size: 200, page: 2 }
    ]);
  });

  it('fileSize が null の場合は 0 を返す', () => {
    const f: ContentDetailFile[] = [
      { fileIndex: 0, fileName: 'img.jpg', length: null, fileSize: null }
    ];
    expect(imageFilePageEntries(f)).toEqual([{ name: 'img.jpg', size: 0, page: 1 }]);
  });

  it('fileName が null のファイルはスキップ（後続の page 番号は保持）', () => {
    const f: ContentDetailFile[] = [
      { fileIndex: 0, fileName: null, length: null, fileSize: 100 },
      { fileIndex: 1, fileName: 'img.jpg', length: null, fileSize: 200 }
    ];
    expect(imageFilePageEntries(f)).toEqual([{ name: 'img.jpg', size: 200, page: 2 }]);
  });

  it('画像ファイルが無い場合は空配列', () => {
    const f: ContentDetailFile[] = [
      { fileIndex: 0, fileName: 'readme.txt', length: null, fileSize: 50 }
    ];
    expect(imageFilePageEntries(f)).toEqual([]);
  });
});

describe('pdfPageEntries', () => {
  it('pageCount=3 のとき「ページ 1」〜「ページ 3」の配列を返す', () => {
    expect(pdfPageEntries(3)).toEqual([
      { name: 'ページ 1', size: 0, page: 1 },
      { name: 'ページ 2', size: 0, page: 2 },
      { name: 'ページ 3', size: 0, page: 3 }
    ]);
  });

  it('pageCount=0 のとき空配列を返す', () => {
    expect(pdfPageEntries(0)).toEqual([]);
  });

  it('pageCount=1 のとき 1 件だけ返す', () => {
    expect(pdfPageEntries(1)).toEqual([{ name: 'ページ 1', size: 0, page: 1 }]);
  });
});
