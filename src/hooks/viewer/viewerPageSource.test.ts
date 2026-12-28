import { describe, it, expect, vi } from 'vitest';
import { createViewerPageSource, type CreateViewerPageSourceParams } from './viewerPageSource';
import { api, buildContentDownloadUrl } from '../../services/api';
import type { ViewerPageCandidateFile } from '../../utils/viewerPageFile';

const files: ViewerPageCandidateFile[] = [
  { fileIndex: 0, fileName: 'p1.png', fileSize: 100 },
  { fileIndex: 1, fileName: 'p2.psd', fileSize: 200 }
];

function makeSource(overrides: Partial<CreateViewerPageSourceParams> = {}) {
  return createViewerPageSource({
    contentId: 5,
    files,
    contentTypeId: 'image',
    reveal: vi.fn(),
    hidden: new Set(),
    naturalSizes: new Map(),
    ...overrides
  });
}

describe('createViewerPageSource', () => {
  it('psd でないページは常に kind:"image"（psdName: null）を返す', () => {
    const source = makeSource();
    expect(source.viewFor(1)).toEqual({
      kind: 'image',
      src: api.getContentPageUrl(5, 1),
      psdName: null
    });
  });

  it('viewFor は quality をそのまま api.getContentPageUrl に渡す', () => {
    const source = makeSource();
    const view = source.viewFor(1, 'thumb');
    expect(view.kind).toBe('image');
    if (view.kind === 'image') {
      expect(view.src).toBe(api.getContentPageUrl(5, 1, 'thumb'));
    }
  });

  it('reveal は渡されたコールバックへそのまま委譲する', () => {
    const reveal = vi.fn();
    const source = makeSource({ reveal });
    source.reveal(3);
    expect(reveal).toHaveBeenCalledWith(3);
  });

  it('downloadUrlFor は resolvePageFile / buildPageDownloadUrl の結果を返す（image 作品）', () => {
    const source = makeSource();
    // page 1 = fileIndex 0（p1.png）
    expect(source.downloadUrlFor(1)).toBe(buildContentDownloadUrl(5, '5:0'));
  });

  it('downloadUrlFor はページを解決できないと null を返す', () => {
    const source = makeSource();
    expect(source.downloadUrlFor(99)).toBeNull();
  });

  describe('psd ページ（hidden に無い = 表示済み）', () => {
    it('kind:"image" のまま、psdName にファイル名を付ける', () => {
      const source = makeSource(); // page 2 = fileIndex 1（p2.psd）
      expect(source.viewFor(2)).toEqual({
        kind: 'image',
        src: api.getContentPageUrl(5, 2),
        psdName: 'p2.psd'
      });
    });
  });

  describe('psd ページ（hidden にある = 未表示）', () => {
    it('kind:"psd-placeholder" を、fileName と meta（W × H · サイズ）付きで返す', () => {
      const source = makeSource({
        hidden: new Set([2]),
        naturalSizes: new Map([[2, { width: 4530, height: 3017 }]])
      });
      const view = source.viewFor(2);
      expect(view.kind).toBe('psd-placeholder');
      if (view.kind === 'psd-placeholder') {
        expect(view.fileName).toBe('p2.psd');
        expect(view.meta).toContain('4530 × 3017');
      }
    });

    it('原寸・サイズが不明なら meta は null になり得る', () => {
      const source = makeSource({
        contentTypeId: 'image',
        files: [{ fileIndex: 0, fileName: 'p1.psd', fileSize: null }],
        hidden: new Set([1]),
        naturalSizes: new Map()
      });
      const view = source.viewFor(1);
      expect(view.kind).toBe('psd-placeholder');
      if (view.kind === 'psd-placeholder') {
        expect(view.fileName).toBe('p1.psd');
        expect(view.meta).toBeNull();
      }
    });

    it('psd でないページは hidden に入っていても image のまま', () => {
      // page 1 = p1.png（psd ではない）。hidden に 1 が入っていても無視される
      const source = makeSource({ hidden: new Set([1, 2]) });
      expect(source.viewFor(1)).toEqual({
        kind: 'image',
        src: api.getContentPageUrl(5, 1),
        psdName: null
      });
    });

    it('downloadUrlFor は hidden（未表示）でも変わらず解決する', () => {
      const source = makeSource({ hidden: new Set([2]) });
      // page 2 = fileIndex 1（p2.psd）
      expect(source.downloadUrlFor(2)).toBe(buildContentDownloadUrl(5, '5:1'));
    });
  });

  describe('overridePage/overrideSrc（psd レイヤーの合成画像。手順18）', () => {
    it('対象ページの src を overrideSrc に差し替える（psdName は保つ）', () => {
      const source = makeSource({
        overridePage: 2,
        overrideSrc: 'https://example.com/composite.webp'
      });
      expect(source.viewFor(2)).toEqual({
        kind: 'image',
        src: 'https://example.com/composite.webp',
        psdName: 'p2.psd'
      });
    });

    it('対象ページ以外は差し替えない', () => {
      const source = makeSource({
        overridePage: 2,
        overrideSrc: 'https://example.com/composite.webp'
      });
      expect(source.viewFor(1)).toEqual({
        kind: 'image',
        src: api.getContentPageUrl(5, 1),
        psdName: null
      });
    });

    it('overrideSrc が null（反転が無い）なら差し替えない', () => {
      const source = makeSource({ overridePage: 2, overrideSrc: null });
      expect(source.viewFor(2)).toEqual({
        kind: 'image',
        src: api.getContentPageUrl(5, 2),
        psdName: 'p2.psd'
      });
    });

    it('対象ページが hidden（psd-placeholder）なら差し替えない', () => {
      const source = makeSource({
        hidden: new Set([2]),
        overridePage: 2,
        overrideSrc: 'https://example.com/composite.webp'
      });
      expect(source.viewFor(2).kind).toBe('psd-placeholder');
    });

    it('overridePage/overrideSrc 省略時は既定の挙動のまま（既存呼び出しに影響しない）', () => {
      const source = makeSource();
      expect(source.viewFor(2)).toEqual({
        kind: 'image',
        src: api.getContentPageUrl(5, 2),
        psdName: 'p2.psd'
      });
    });
  });
});
